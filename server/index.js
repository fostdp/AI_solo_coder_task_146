const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const schedule = require('node-schedule');
const path = require('path');
const db = require('./database');
const { createWaterQualityAnalyzer, validateWaterQualityData } = require('./waterQualityAnalyzer');
const { createFeedingScheduler, validateFeedingParams } = require('./feedingScheduler');
const { createFishSpeciesManager } = require('./fishSpeciesManager');
const { createDiseaseDetector } = require('./diseaseDetector');
const { createShareManager } = require('./shareManager');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

const clients = {
    frontend: [],
    hardware: null
};

const scheduledJobs = {
    jobs: new Map()
};

const feedingScheduler = createFeedingScheduler();
const waterAnalyzer = createWaterQualityAnalyzer();
const speciesManager = createFishSpeciesManager();
const diseaseDetector = createDiseaseDetector();
const shareManager = createShareManager();

let currentTankId = 'default';

function broadcast(type, data, tankId = null) {
    const message = JSON.stringify({ type, data, tankId });
    clients.frontend.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
}

function sendToHardware(type, data) {
    if (clients.hardware && clients.hardware.readyState === WebSocket.OPEN) {
        clients.hardware.send(JSON.stringify({ type, data }));
        return true;
    }
    return false;
}

function analyzeActivity(tankId = 'default') {
    const activityRecords = db.getActivity(30, tankId);
    if (activityRecords.length < 5) {
        return null;
    }

    const activityByHour = {};
    activityRecords.forEach(record => {
        const hour = new Date(record.timestamp).getHours();
        if (!activityByHour[hour]) {
            activityByHour[hour] = [];
        }
        activityByHour[hour].push(record.activityLevel);
    });

    const hourAverages = [];
    Object.keys(activityByHour).forEach(hour => {
        const values = activityByHour[hour];
        const avg = values.reduce((a, b) => a + b, 0) / values.length;
        hourAverages.push({ hour: parseInt(hour), avgActivity: avg });
    });

    hourAverages.sort((a, b) => b.avgActivity - a.avgActivity);

    const topHours = hourAverages.slice(0, 3);
    const recommendation = {
        bestHours: topHours,
        confidence: Math.min(100, hourAverages.length * 10),
        suggestedAmount: 2.5 + (topHours[0]?.avgActivity || 50) / 100
    };

    db.saveRecommendation(recommendation, tankId);
    return recommendation;
}

function executeFeeding(plan, requestId = null, tankId = 'default') {
    const feedCheck = feedingScheduler.canFeed(requestId);
    
    if (!feedCheck.canFeed) {
        console.log(`[防重复] 拒绝投喂: ${feedCheck.reason}`);
        return { 
            success: false, 
            reason: feedCheck.reason, 
            remaining: feedCheck.remaining || 0,
            cooldown: feedCheck.cooldownMs
        };
    }

    const validation = validateFeedingParams({ amount: plan.amount });
    if (!validation.valid) {
        return { success: false, reason: 'invalid_params', errors: validation.errors };
    }

    feedingScheduler.recordFeeding(requestId);

    const feedData = {
        amount: plan.amount || 3,
        planId: plan.id,
        planName: plan.name,
        requestId,
        tankId
    };

    const sent = sendToHardware('FEED', feedData);
    
    db.addFeedingLog({
        ...feedData,
        source: plan.id ? 'scheduled' : 'manual',
        hardwareOnline: sent,
        status: sent ? 'sent' : 'queued'
    }, tankId);

    broadcast('FEEDING_STARTED', { ...feedData, hardwareOnline: sent, cooldown: feedingScheduler.cooldownMs }, tankId);
    
    setTimeout(() => {
        feedingScheduler.completeFeeding();
    }, 2000);
    
    return { success: true, sent, cooldown: feedingScheduler.cooldownMs };
}

function scheduleFeedingPlans() {
    scheduledJobs.jobs.forEach(job => job.cancel());
    scheduledJobs.jobs.clear();

    const tanks = db.getFishTanks();
    tanks.forEach(tank => {
        const plans = db.getFeedingPlans(tank.id).filter(p => p.enabled);
        plans.forEach(plan => {
            if (plan.type === 'daily' && plan.time) {
                const [hour, minute] = plan.time.split(':').map(Number);
                const rule = new schedule.RecurrenceRule();
                rule.hour = hour;
                rule.minute = minute;
                
                const job = schedule.scheduleJob(rule, () => {
                    executeFeeding(plan, null, tank.id);
                });
                scheduledJobs.jobs.set(`${tank.id}-${plan.id}`, job);
            }
        });
    });

    console.log(`已调度 ${scheduledJobs.jobs.size} 个投喂计划`);
}

function checkDiseaseAlerts(activityData, waterQuality, tankId) {
    const tank = db.getFishTank(tankId);
    const species = tank?.species || [];
    
    const result = diseaseDetector.detectDiseases(
        activityData,
        waterQuality,
        tankId,
        species
    );

    if (result.alerts && result.alerts.length > 0) {
        result.alerts.forEach(alert => {
            db.addDiseaseAlert({
                diseaseId: alert.diseaseId,
                diseaseName: alert.diseaseName,
                confidence: alert.confidence,
                severity: alert.severity,
                riskLevel: alert.riskLevel,
                evidences: alert.evidences,
                symptoms: alert.symptoms,
                treatment: alert.treatment
            }, tankId);
        });

        broadcast('DISEASE_ALERT', {
            tankId,
            alerts: result.alerts,
            timestamp: new Date().toISOString()
        }, tankId);

        console.log(`[疾病预警] 鱼缸 ${tankId} 检测到潜在疾病: ${result.alerts.map(a => a.diseaseName).join(', ')}`);
    }

    return result;
}

wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost:8080');
    const clientType = url.searchParams.get('type') || 'frontend';
    const tankId = url.searchParams.get('tankId') || 'default';

    if (clientType === 'hardware') {
        clients.hardware = ws;
        console.log('硬件设备已连接');
        broadcast('HARDWARE_STATUS', { online: true });
    } else {
        clients.frontend.push(ws);
        console.log(`前端客户端已连接 (当前: ${clients.frontend.length})`);
        
        const tanks = db.getFishTanks();
        const latestWater = db.getLatestWaterQuality(tankId);
        const latestActivity = db.getLatestActivity(tankId);
        const plans = db.getFeedingPlans(tankId);
        const logs = db.getFeedingLogs(10, tankId);
        const recommendation = db.getLatestRecommendation(tankId);
        const alerts = db.getUnacknowledgedAlerts(tankId);
        const shares = shareManager.getSharesForTank(tankId);
        const currentTank = db.getFishTank(tankId);
        const speciesList = speciesManager.getAllSpecies();
        
        ws.send(JSON.stringify({ type: 'INIT_DATA', data: {
            tanks,
            currentTankId: tankId,
            currentTank,
            waterQuality: latestWater,
            activity: latestActivity,
            feedingPlans: plans,
            feedingLogs: logs,
            recommendation,
            diseaseAlerts: alerts,
            shareLinks: shares,
            speciesList,
            hardwareOnline: clients.hardware?.readyState === WebSocket.OPEN
        }}));
    }

    ws.on('message', (message) => {
        try {
            const { type, data } = JSON.parse(message);
            const msgTankId = data?.tankId || currentTankId;

            if (type === 'WATER_QUALITY') {
                const validation = validateWaterQualityData(data);
                if (!validation.valid) {
                    console.log(`[数据丢弃] 无效水质数据: ${validation.error}`);
                    return;
                }

                const record = db.addWaterQuality(data, msgTankId);
                const analysis = waterAnalyzer.analyze(data);
                
                const broadcastData = {
                    ...record,
                    analysis: {
                        status: analysis.status,
                        warnings: analysis.warnings,
                        isWaterChange: analysis.isWaterChange
                    }
                };
                
                broadcast('WATER_QUALITY', broadcastData, msgTankId);
                
                const latestActivity = db.getLatestActivity(msgTankId);
                if (latestActivity) {
                    checkDiseaseAlerts(latestActivity, data, msgTankId);
                }
                
                if (analysis.isWaterChange) {
                    console.log(`[水质] 检测到换水操作`);
                }
                if (analysis.warnings.length > 0 && !waterAnalyzer.isWaterChangeActive()) {
                    console.log(`[水质告警] ${analysis.warnings.join('; ')}`);
                }
            }

            if (type === 'ACTIVITY') {
                const record = db.addActivity(data, msgTankId);
                broadcast('ACTIVITY', record, msgTankId);
                
                const latestWater = db.getLatestWaterQuality(msgTankId);
                if (latestWater) {
                    checkDiseaseAlerts(data, latestWater, msgTankId);
                }
                
                const activityRecords = db.getActivity(30, msgTankId);
                if (activityRecords.length % 10 === 0) {
                    const recommendation = analyzeActivity(msgTankId);
                    if (recommendation) {
                        broadcast('RECOMMENDATION', recommendation, msgTankId);
                    }
                }
            }

            if (type === 'FEEDING_CONFIRMED') {
                feedingScheduler.completeFeeding();
                broadcast('FEEDING_CONFIRMED', data, msgTankId);
            }

            if (type === 'SWITCH_TANK') {
                currentTankId = data.tankId;
                const tank = db.getFishTank(data.tankId);
                if (tank) {
                    const tankWater = db.getLatestWaterQuality(data.tankId);
                    const tankActivity = db.getLatestActivity(data.tankId);
                    const tankPlans = db.getFeedingPlans(data.tankId);
                    const tankLogs = db.getFeedingLogs(10, data.tankId);
                    const tankRecommendation = db.getLatestRecommendation(data.tankId);
                    const tankAlerts = db.getUnacknowledgedAlerts(data.tankId);
                    const tankShares = shareManager.getSharesForTank(data.tankId);
                    
                    ws.send(JSON.stringify({ type: 'TANK_SWITCHED', data: {
                        tankId: data.tankId,
                        tank,
                        waterQuality: tankWater,
                        activity: tankActivity,
                        feedingPlans: tankPlans,
                        feedingLogs: tankLogs,
                        recommendation: tankRecommendation,
                        diseaseAlerts: tankAlerts,
                        shareLinks: tankShares
                    }}));
                }
            }

        } catch (e) {
            console.error('消息解析错误:', e);
        }
    });

    ws.on('close', () => {
        if (clientType === 'hardware') {
            clients.hardware = null;
            console.log('硬件设备已断开');
            broadcast('HARDWARE_STATUS', { online: false });
        } else {
            clients.frontend = clients.frontend.filter(c => c !== ws);
            console.log(`前端客户端已断开 (当前: ${clients.frontend.length})`);
        }
    });
});

app.get('/api/tanks', (req, res) => {
    res.json(db.getFishTanks());
});

app.get('/api/tanks/:id', (req, res) => {
    const tank = db.getFishTank(req.params.id);
    if (tank) {
        res.json(tank);
    } else {
        res.status(404).json({ error: '鱼缸不存在' });
    }
});

app.post('/api/tanks', (req, res) => {
    const tank = db.addFishTank(req.body);
    broadcast('TANKS_UPDATED', db.getFishTanks());
    scheduleFeedingPlans();
    res.json(tank);
});

app.put('/api/tanks/:id', (req, res) => {
    const tank = db.updateFishTank(req.params.id, req.body);
    if (tank) {
        broadcast('TANKS_UPDATED', db.getFishTanks());
        res.json(tank);
    } else {
        res.status(404).json({ error: '鱼缸不存在' });
    }
});

app.delete('/api/tanks/:id', (req, res) => {
    if (db.deleteFishTank(req.params.id)) {
        broadcast('TANKS_UPDATED', db.getFishTanks());
        scheduleFeedingPlans();
        res.json({ success: true });
    } else {
        res.status(404).json({ error: '鱼缸不存在或无法删除' });
    }
});

app.put('/api/tanks/:id/species', (req, res) => {
    const tank = db.getFishTank(req.params.id);
    if (!tank) {
        return res.status(404).json({ error: '鱼缸不存在' });
    }
    const updated = db.updateFishTank(req.params.id, { species: req.body.species || [] });
    res.json(updated);
});

app.get('/api/species', (req, res) => {
    res.json(speciesManager.getAllSpecies());
});

app.get('/api/species/:id', (req, res) => {
    const species = speciesManager.getSpeciesById(req.params.id);
    if (species) {
        res.json(species);
    } else {
        res.status(404).json({ error: '品种不存在' });
    }
});

app.post('/api/species/identify', (req, res) => {
    const result = speciesManager.identifySpecies(req.body);
    res.json(result);
});

app.get('/api/tanks/:id/food-recommendation', (req, res) => {
    const recommendation = speciesManager.recommendFoodForTank(req.params.id);
    res.json(recommendation);
});

app.get('/api/species/:id/compatible', (req, res) => {
    const compatible = speciesManager.getCompatibleSpecies(req.params.id);
    res.json(compatible);
});

app.get('/api/shares/tank/:tankId', (req, res) => {
    res.json(shareManager.getSharesForTank(req.params.tankId));
});

app.post('/api/shares', (req, res) => {
    const { tankId, ...options } = req.body;
    if (!tankId) {
        return res.status(400).json({ error: '缺少鱼缸ID' });
    }
    const result = shareManager.createShare(tankId, options);
    if (result.success) {
        broadcast('SHARES_UPDATED', shareManager.getSharesForTank(tankId), tankId);
        res.json(result.share);
    } else {
        res.status(400).json(result);
    }
});

app.post('/api/shares/temporary-feed', (req, res) => {
    const { tankId, ...options } = req.body;
    if (!tankId) {
        return res.status(400).json({ error: '缺少鱼缸ID' });
    }
    const result = shareManager.createTemporaryFeedShare(tankId, options);
    if (result.success) {
        broadcast('SHARES_UPDATED', shareManager.getSharesForTank(tankId), tankId);
        res.json(result.share);
    } else {
        res.status(400).json(result);
    }
});

app.get('/api/shares/:code', (req, res) => {
    const result = shareManager.validateShare(req.params.code);
    res.json(result);
});

app.post('/api/shares/:code/revoke', (req, res) => {
    const link = shareManager.revokeShare(req.params.code);
    if (link) {
        broadcast('SHARES_UPDATED', shareManager.getSharesForTank(link.tankId), link.tankId);
        res.json({ success: true });
    } else {
        res.status(404).json({ error: '分享链接不存在' });
    }
});

app.delete('/api/shares/:code', (req, res) => {
    const link = db.getShareLink(req.params.code);
    if (shareManager.deleteShare(req.params.code)) {
        if (link) {
            broadcast('SHARES_UPDATED', shareManager.getSharesForTank(link.tankId), link.tankId);
        }
        res.json({ success: true });
    } else {
        res.status(404).json({ error: '分享链接不存在' });
    }
});

app.get('/api/shares/:code/stats', (req, res) => {
    const stats = shareManager.getShareStats(req.params.code);
    if (stats) {
        res.json(stats);
    } else {
        res.status(404).json({ error: '分享链接不存在' });
    }
});

app.get('/api/share/:code/tank', (req, res) => {
    const result = shareManager.validateShare(req.params.code);
    if (!result.valid) {
        return res.status(403).json(result);
    }
    
    const publicData = shareManager.getPublicTankData(result.share.tankId, req.params.code);
    res.json(publicData);
});

app.post('/api/share/:code/feed', (req, res) => {
    const canFeedCheck = shareManager.canFeed(req.params.code);
    if (!canFeedCheck.allowed) {
        return res.status(403).json({ success: false, reason: canFeedCheck.reason });
    }

    const { amount = 3 } = req.body;
    const recordResult = shareManager.recordFeed(req.params.code, amount);
    if (!recordResult.success) {
        return res.status(400).json(recordResult);
    }

    const share = canFeedCheck.share;
    const feedResult = executeFeeding({ amount, name: '分享投喂' }, null, share.tankId);
    
    if (feedResult.success) {
        res.json({ 
            success: true, 
            cooldown: feedResult.cooldown,
            feedsRemaining: recordResult.feedsRemaining
        });
    } else {
        res.status(429).json(feedResult);
    }
});

app.get('/api/diseases', (req, res) => {
    res.json(diseaseDetector.getAllDiseases());
});

app.get('/api/diseases/:id', (req, res) => {
    const disease = diseaseDetector.getDiseaseInfo(req.params.id);
    if (disease) {
        res.json(disease);
    } else {
        res.status(404).json({ error: '疾病不存在' });
    }
});

app.post('/api/diseases/by-symptoms', (req, res) => {
    const matches = diseaseDetector.getDiseaseBySymptoms(req.body.symptoms || []);
    res.json(matches);
});

app.get('/api/alerts/tank/:tankId', (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    res.json(db.getDiseaseAlerts(limit, req.params.tankId));
});

app.get('/api/alerts/tank/:tankId/unacknowledged', (req, res) => {
    res.json(db.getUnacknowledgedAlerts(req.params.tankId));
});

app.post('/api/alerts/:id/acknowledge', (req, res) => {
    const alert = db.acknowledgeDiseaseAlert(req.params.id);
    if (alert) {
        res.json({ success: true, alert });
    } else {
        res.status(404).json({ error: '预警不存在' });
    }
});

app.get('/api/plans', (req, res) => {
    const tankId = req.query.tankId || currentTankId;
    res.json(db.getFeedingPlans(tankId));
});

app.post('/api/plans', (req, res) => {
    const tankId = req.body.tankId || currentTankId;
    const plan = db.addFeedingPlan(req.body, tankId);
    broadcast('PLAN_UPDATED', db.getFeedingPlans(tankId), tankId);
    scheduleFeedingPlans();
    res.json(plan);
});

app.put('/api/plans/:id', (req, res) => {
    const plan = db.updateFeedingPlan(req.params.id, req.body);
    if (plan) {
        broadcast('PLAN_UPDATED', db.getFeedingPlans(plan.tankId), plan.tankId);
        scheduleFeedingPlans();
        res.json(plan);
    } else {
        res.status(404).json({ error: '计划不存在' });
    }
});

app.delete('/api/plans/:id', (req, res) => {
    const plans = db.getFeedingPlans();
    const plan = plans.find(p => p.id === parseInt(req.params.id));
    if (db.deleteFeedingPlan(req.params.id)) {
        if (plan) {
            broadcast('PLAN_UPDATED', db.getFeedingPlans(plan.tankId), plan.tankId);
            scheduleFeedingPlans();
        }
        res.json({ success: true });
    } else {
        res.status(404).json({ error: '计划不存在' });
    }
});

app.get('/api/logs', (req, res) => {
    const tankId = req.query.tankId || currentTankId;
    const limit = parseInt(req.query.limit) || 50;
    res.json(db.getFeedingLogs(limit, tankId));
});

app.get('/api/water-quality', (req, res) => {
    const tankId = req.query.tankId || currentTankId;
    const limit = parseInt(req.query.limit) || 100;
    res.json(db.getWaterQuality(limit, tankId));
});

app.get('/api/activity', (req, res) => {
    const tankId = req.query.tankId || currentTankId;
    const limit = parseInt(req.query.limit) || 100;
    res.json(db.getActivity(limit, tankId));
});

app.post('/api/feed-now', (req, res) => {
    const { amount = 3, requestId = null, tankId = currentTankId } = req.body;
    const result = executeFeeding({ amount, name: '手动投喂' }, requestId, tankId);
    
    if (result.success) {
        res.json({ success: true, cooldown: result.cooldown });
    } else if (result.reason === 'cooldown') {
        res.status(429).json({ 
            success: false, 
            reason: 'cooldown', 
            remaining: result.remaining,
            cooldown: result.cooldown
        });
    } else if (result.reason === 'duplicate_request_id') {
        res.status(429).json({ success: false, reason: 'duplicate' });
    } else {
        res.status(400).json({ success: false, reason: result.reason, errors: result.errors });
    }
});

app.get('/api/recommendation', (req, res) => {
    const tankId = req.query.tankId || currentTankId;
    const rec = analyzeActivity(tankId);
    if (rec) {
        res.json(rec);
    } else {
        res.json(db.getLatestRecommendation(tankId));
    }
});

app.get('/share/:code', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'share.html'));
});

const PORT = 8080;
server.listen(PORT, () => {
    console.log(`智能鱼缸投喂器服务运行在 http://localhost:${PORT}`);
    console.log('等待硬件设备和前端连接...');
    scheduleFeedingPlans();
});
