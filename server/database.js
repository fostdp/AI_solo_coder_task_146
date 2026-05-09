const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const WATER_QUALITY_FILE = path.join(DATA_DIR, 'water_quality.json');
const ACTIVITY_FILE = path.join(DATA_DIR, 'activity.json');
const FEEDING_PLANS_FILE = path.join(DATA_DIR, 'feeding_plans.json');
const FEEDING_LOGS_FILE = path.join(DATA_DIR, 'feeding_logs.json');
const RECOMMENDATIONS_FILE = path.join(DATA_DIR, 'recommendations.json');
const FISH_TANKS_FILE = path.join(DATA_DIR, 'fish_tanks.json');
const FISH_SPECIES_FILE = path.join(DATA_DIR, 'fish_species.json');
const SHARE_LINKS_FILE = path.join(DATA_DIR, 'share_links.json');
const DISEASE_ALERTS_FILE = path.join(DATA_DIR, 'disease_alerts.json');

function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
}

function readJSONFile(filePath, defaultData) {
    ensureDataDir();
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, JSON.stringify(defaultData, null, 2));
        return defaultData;
    }
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        return defaultData;
    }
}

function writeJSONFile(filePath, data) {
    ensureDataDir();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

const db = {
    addWaterQuality: (data, tankId = 'default') => {
        const records = readJSONFile(WATER_QUALITY_FILE, []);
        records.push({
            id: Date.now(),
            tankId,
            timestamp: new Date().toISOString(),
            ...data
        });
        writeJSONFile(WATER_QUALITY_FILE, records.slice(-1000));
        return records[records.length - 1];
    },

    getWaterQuality: (limit = 100, tankId = null) => {
        const records = readJSONFile(WATER_QUALITY_FILE, []);
        let filtered = records;
        if (tankId) {
            filtered = records.filter(r => r.tankId === tankId);
        }
        return filtered.slice(-limit).reverse();
    },

    getLatestWaterQuality: (tankId = 'default') => {
        const records = readJSONFile(WATER_QUALITY_FILE, []);
        const tankRecords = records.filter(r => r.tankId === tankId);
        return tankRecords.length > 0 ? tankRecords[tankRecords.length - 1] : null;
    },

    addActivity: (data, tankId = 'default') => {
        const records = readJSONFile(ACTIVITY_FILE, []);
        records.push({
            id: Date.now(),
            tankId,
            timestamp: new Date().toISOString(),
            ...data
        });
        writeJSONFile(ACTIVITY_FILE, records.slice(-1000));
        return records[records.length - 1];
    },

    getActivity: (limit = 100, tankId = null) => {
        const records = readJSONFile(ACTIVITY_FILE, []);
        let filtered = records;
        if (tankId) {
            filtered = records.filter(r => r.tankId === tankId);
        }
        return filtered.slice(-limit).reverse();
    },

    getLatestActivity: (tankId = 'default') => {
        const records = readJSONFile(ACTIVITY_FILE, []);
        const tankRecords = records.filter(r => r.tankId === tankId);
        return tankRecords.length > 0 ? tankRecords[tankRecords.length - 1] : null;
    },

    getFeedingPlans: (tankId = null) => {
        const plans = readJSONFile(FEEDING_PLANS_FILE, []);
        if (tankId) {
            return plans.filter(p => p.tankId === tankId);
        }
        return plans;
    },

    addFeedingPlan: (plan, tankId = 'default') => {
        const plans = readJSONFile(FEEDING_PLANS_FILE, []);
        const newPlan = {
            id: Date.now(),
            tankId,
            createdAt: new Date().toISOString(),
            enabled: true,
            ...plan
        };
        plans.push(newPlan);
        writeJSONFile(FEEDING_PLANS_FILE, plans);
        return newPlan;
    },

    updateFeedingPlan: (id, updates) => {
        const plans = readJSONFile(FEEDING_PLANS_FILE, []);
        const index = plans.findIndex(p => p.id === parseInt(id));
        if (index !== -1) {
            plans[index] = { ...plans[index], ...updates, updatedAt: new Date().toISOString() };
            writeJSONFile(FEEDING_PLANS_FILE, plans);
            return plans[index];
        }
        return null;
    },

    deleteFeedingPlan: (id) => {
        const plans = readJSONFile(FEEDING_PLANS_FILE, []);
        const filtered = plans.filter(p => p.id !== parseInt(id));
        writeJSONFile(FEEDING_PLANS_FILE, filtered);
        return filtered.length < plans.length;
    },

    addFeedingLog: (log, tankId = 'default') => {
        const logs = readJSONFile(FEEDING_LOGS_FILE, []);
        const newLog = {
            id: Date.now(),
            tankId,
            timestamp: new Date().toISOString(),
            ...log
        };
        logs.push(newLog);
        writeJSONFile(FEEDING_LOGS_FILE, logs.slice(-500));
        return newLog;
    },

    getFeedingLogs: (limit = 50, tankId = null) => {
        const logs = readJSONFile(FEEDING_LOGS_FILE, []);
        let filtered = logs;
        if (tankId) {
            filtered = logs.filter(l => l.tankId === tankId);
        }
        return filtered.slice(-limit).reverse();
    },

    saveRecommendation: (data, tankId = 'default') => {
        const recommendations = readJSONFile(RECOMMENDATIONS_FILE, []);
        const newRec = {
            id: Date.now(),
            tankId,
            timestamp: new Date().toISOString(),
            ...data
        };
        recommendations.push(newRec);
        writeJSONFile(RECOMMENDATIONS_FILE, recommendations.slice(-100));
        return newRec;
    },

    getLatestRecommendation: (tankId = 'default') => {
        const recommendations = readJSONFile(RECOMMENDATIONS_FILE, []);
        const tankRecs = recommendations.filter(r => r.tankId === tankId);
        return tankRecs.length > 0 ? tankRecs[tankRecs.length - 1] : null;
    },

    getFishTanks: () => {
        const tanks = readJSONFile(FISH_TANKS_FILE, []);
        if (tanks.length === 0) {
            const defaultTank = {
                id: 'default',
                name: '我的鱼缸',
                description: '默认鱼缸',
                createdAt: new Date().toISOString(),
                species: [],
                capacity: 100,
                location: '客厅',
                settings: {
                    targetTemp: 26,
                    targetPH: 7.2,
                    cooldownMs: 5000
                }
            };
            db.addFishTank(defaultTank);
            return [defaultTank];
        }
        return tanks;
    },

    getFishTank: (id) => {
        const tanks = readJSONFile(FISH_TANKS_FILE, []);
        return tanks.find(t => t.id === id) || null;
    },

    addFishTank: (tank) => {
        const tanks = readJSONFile(FISH_TANKS_FILE, []);
        const newTank = {
            id: tank.id || generateId(),
            createdAt: new Date().toISOString(),
            species: [],
            capacity: 100,
            location: '',
            settings: {
                targetTemp: 26,
                targetPH: 7.2,
                cooldownMs: 5000
            },
            ...tank
        };
        tanks.push(newTank);
        writeJSONFile(FISH_TANKS_FILE, tanks);
        return newTank;
    },

    updateFishTank: (id, updates) => {
        const tanks = readJSONFile(FISH_TANKS_FILE, []);
        const index = tanks.findIndex(t => t.id === id);
        if (index !== -1) {
            tanks[index] = { ...tanks[index], ...updates, updatedAt: new Date().toISOString() };
            writeJSONFile(FISH_TANKS_FILE, tanks);
            return tanks[index];
        }
        return null;
    },

    deleteFishTank: (id) => {
        if (id === 'default') return false;
        const tanks = readJSONFile(FISH_TANKS_FILE, []);
        const filtered = tanks.filter(t => t.id !== id);
        writeJSONFile(FISH_TANKS_FILE, filtered);
        return filtered.length < tanks.length;
    },

    getFishSpecies: () => {
        const species = readJSONFile(FISH_SPECIES_FILE, []);
        if (species.length === 0) {
            const defaultSpecies = [
                {
                    id: 'goldfish',
                    name: '金鱼',
                    scientificName: 'Carassius auratus',
                    image: '🐠',
                    description: '最常见的观赏鱼，适应性强',
                    waterParams: {
                        tempRange: [18, 28],
                        phRange: [6.5, 8.0],
                        hardnessRange: [5, 19]
                    },
                    feeding: {
                        preferredFoods: ['颗粒饲料', '红虫', '水蚤'],
                        feedingFrequency: '每日2次',
                        amountPerFeed: '适量，5分钟内吃完',
                        recommendedFoods: [
                            { brand: '统一', type: '金鱼专用颗粒', rating: 4.8 },
                            { brand: '神阳', type: '胚芽饲料', rating: 4.7 }
                        ]
                    },
                    behavior: {
                        activityLevel: 'medium',
                        social: 'peaceful',
                        tankSize: '20L以上'
                    },
                    commonDiseases: ['白点病', '水霉病', '肠炎']
                },
                {
                    id: 'guppy',
                    name: '孔雀鱼',
                    scientificName: 'Poecilia reticulata',
                    image: '🐟',
                    description: '色彩斑斓，容易繁殖的热带鱼',
                    waterParams: {
                        tempRange: [22, 28],
                        phRange: [7.0, 8.5],
                        hardnessRange: [8, 12]
                    },
                    feeding: {
                        preferredFoods: ['薄片饲料', '丰年虾', '微颗粒'],
                        feedingFrequency: '每日2-3次',
                        amountPerFeed: '少量多次',
                        recommendedFoods: [
                            { brand: 'Tetra', type: '薄片饲料', rating: 4.6 },
                            { brand: '高够力', type: '小型鱼专用', rating: 4.8 }
                        ]
                    },
                    behavior: {
                        activityLevel: 'high',
                        social: 'peaceful',
                        tankSize: '10L以上'
                    },
                    commonDiseases: ['白点病', '烂尾病']
                },
                {
                    id: 'betta',
                    name: '斗鱼',
                    scientificName: 'Betta splendens',
                    image: '🐡',
                    description: '华丽的热带鱼，雄性攻击性强',
                    waterParams: {
                        tempRange: [24, 30],
                        phRange: [6.0, 7.5],
                        hardnessRange: [2, 12]
                    },
                    feeding: {
                        preferredFoods: ['红虫', '血虫', '专用颗粒'],
                        feedingFrequency: '每日1-2次',
                        amountPerFeed: '少量',
                        recommendedFoods: [
                            { brand: 'Hikari', type: '斗鱼专用', rating: 4.9 },
                            { brand: 'Ocean Nutrition', type: '冻干血虫', rating: 4.7 }
                        ]
                    },
                    behavior: {
                        activityLevel: 'medium',
                        social: 'aggressive',
                        tankSize: '5L以上，单独饲养'
                    },
                    commonDiseases: ['水霉病', '白点病', '腹水']
                },
                {
                    id: 'neon_tetra',
                    name: '霓虹灯鱼',
                    scientificName: 'Paracheirodon innesi',
                    image: '💎',
                    description: '经典的小型热带观赏鱼，带有霓虹光泽',
                    waterParams: {
                        tempRange: [20, 26],
                        phRange: [5.5, 7.5],
                        hardnessRange: [1, 10]
                    },
                    feeding: {
                        preferredFoods: ['微颗粒', '丰年虾幼体', '薄片'],
                        feedingFrequency: '每日2-3次',
                        amountPerFeed: '少量',
                        recommendedFoods: [
                            { brand: 'Sera', type: '微颗粒饲料', rating: 4.7 },
                            { brand: 'Hikari', type: '热带微颗粒', rating: 4.8 }
                        ]
                    },
                    behavior: {
                        activityLevel: 'high',
                        social: 'peaceful',
                        tankSize: '30L以上，群养'
                    },
                    commonDiseases: ['白点病', '霓虹灯病']
                }
            ];
            writeJSONFile(FISH_SPECIES_FILE, defaultSpecies);
            return defaultSpecies;
        }
        return species;
    },

    getFishSpeciesById: (id) => {
        const species = readJSONFile(FISH_SPECIES_FILE, []);
        return species.find(s => s.id === id) || null;
    },

    addFishSpecies: (species) => {
        const allSpecies = readJSONFile(FISH_SPECIES_FILE, []);
        const newSpecies = {
            id: species.id || generateId(),
            createdAt: new Date().toISOString(),
            ...species
        };
        allSpecies.push(newSpecies);
        writeJSONFile(FISH_SPECIES_FILE, allSpecies);
        return newSpecies;
    },

    updateFishSpecies: (id, updates) => {
        const species = readJSONFile(FISH_SPECIES_FILE, []);
        const index = species.findIndex(s => s.id === id);
        if (index !== -1) {
            species[index] = { ...species[index], ...updates, updatedAt: new Date().toISOString() };
            writeJSONFile(FISH_SPECIES_FILE, species);
            return species[index];
        }
        return null;
    },

    getShareLinks: (tankId = null) => {
        const links = readJSONFile(SHARE_LINKS_FILE, []);
        if (tankId) {
            return links.filter(l => l.tankId === tankId);
        }
        return links;
    },

    getShareLink: (code) => {
        const links = readJSONFile(SHARE_LINKS_FILE, []);
        return links.find(l => l.code === code) || null;
    },

    createShareLink: (shareData) => {
        const links = readJSONFile(SHARE_LINKS_FILE, []);
        const code = Math.random().toString(36).substring(2, 8).toUpperCase();
        const newLink = {
            id: generateId(),
            code,
            createdAt: new Date().toISOString(),
            expiresAt: shareData.expiresAt || null,
            tankId: shareData.tankId,
            permissions: shareData.permissions || ['view'],
            usedCount: 0,
            maxUses: shareData.maxUses || null,
            createdBy: shareData.createdBy || 'owner',
            isActive: true,
            ...shareData
        };
        links.push(newLink);
        writeJSONFile(SHARE_LINKS_FILE, links);
        return newLink;
    },

    updateShareLink: (code, updates) => {
        const links = readJSONFile(SHARE_LINKS_FILE, []);
        const index = links.findIndex(l => l.code === code);
        if (index !== -1) {
            links[index] = { ...links[index], ...updates, updatedAt: new Date().toISOString() };
            writeJSONFile(SHARE_LINKS_FILE, links);
            return links[index];
        }
        return null;
    },

    deleteShareLink: (code) => {
        const links = readJSONFile(SHARE_LINKS_FILE, []);
        const filtered = links.filter(l => l.code !== code);
        writeJSONFile(SHARE_LINKS_FILE, filtered);
        return filtered.length < links.length;
    },

    validateShareLink: (code) => {
        const link = db.getShareLink(code);
        if (!link || !link.isActive) return { valid: false, reason: 'invalid_link' };
        if (link.expiresAt && new Date(link.expiresAt) < new Date()) {
            return { valid: false, reason: 'expired' };
        }
        if (link.maxUses && link.usedCount >= link.maxUses) {
            return { valid: false, reason: 'max_uses_reached' };
        }
        return { valid: true, link };
    },

    useShareLink: (code) => {
        const validation = db.validateShareLink(code);
        if (!validation.valid) return validation;
        const link = validation.link;
        link.usedCount++;
        db.updateShareLink(code, { usedCount: link.usedCount });
        return { valid: true, link };
    },

    getDiseaseAlerts: (limit = 50, tankId = null) => {
        const alerts = readJSONFile(DISEASE_ALERTS_FILE, []);
        let filtered = alerts;
        if (tankId) {
            filtered = alerts.filter(a => a.tankId === tankId);
        }
        return filtered.slice(-limit).reverse();
    },

    addDiseaseAlert: (alert, tankId = 'default') => {
        const alerts = readJSONFile(DISEASE_ALERTS_FILE, []);
        const newAlert = {
            id: generateId(),
            tankId,
            timestamp: new Date().toISOString(),
            acknowledged: false,
            ...alert
        };
        alerts.push(newAlert);
        writeJSONFile(DISEASE_ALERTS_FILE, alerts.slice(-200));
        return newAlert;
    },

    acknowledgeDiseaseAlert: (id) => {
        const alerts = readJSONFile(DISEASE_ALERTS_FILE, []);
        const index = alerts.findIndex(a => a.id === id);
        if (index !== -1) {
            alerts[index].acknowledged = true;
            alerts[index].acknowledgedAt = new Date().toISOString();
            writeJSONFile(DISEASE_ALERTS_FILE, alerts);
            return alerts[index];
        }
        return null;
    },

    getUnacknowledgedAlerts: (tankId = null) => {
        const alerts = db.getDiseaseAlerts(100, tankId);
        return alerts.filter(a => !a.acknowledged);
    }
};

module.exports = db;
