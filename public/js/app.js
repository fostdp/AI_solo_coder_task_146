const WS_URL = 'ws://' + window.location.host + '/?type=frontend';
let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;

let currentWaterQuality = null;
let currentActivity = null;
let feedingPlans = [];
let feedingLogs = [];
let hardwareOnline = false;

let allSpecies = [];
let currentTank = null;
let allTanks = [];
let tankSpecies = [];
let diseaseAlerts = [];
let shareLinks = [];
let selectedSpeciesIds = [];

const feedCooldown = {
    isCooldown: false,
    cooldownEndTime: 0
};

function generateRequestId() {
    return Date.now().toString() + '-' + Math.random().toString(36).substr(2, 9);
}

function updateFeedButtonState() {
    const btn = document.getElementById('feed-now-btn');
    if (!btn) return;

    if (feedCooldown.isCooldown && Date.now() < feedCooldown.cooldownEndTime) {
        const remaining = Math.ceil((feedCooldown.cooldownEndTime - Date.now()) / 1000);
        btn.disabled = true;
        btn.textContent = `⏳ 冷却中 (${remaining}s)`;
        btn.style.opacity = '0.6';
    } else {
        feedCooldown.isCooldown = false;
        btn.disabled = false;
        btn.textContent = '🍽️ 立即投喂';
        btn.style.opacity = '1';
    }
}

setInterval(updateFeedButtonState, 500);

function connectWebSocket() {
    ws = new WebSocket(WS_URL);

    ws.onopen = () => {
        console.log('[WebSocket] 已连接');
        updateConnectionStatus(true);
        reconnectAttempts = 0;
    };

    ws.onmessage = (event) => {
        try {
            const { type, data } = JSON.parse(event.data);
            handleMessage(type, data);
        } catch (e) {
            console.error('[WebSocket] 消息解析错误:', e);
        }
    };

    ws.onclose = () => {
        console.log('[WebSocket] 已断开');
        updateConnectionStatus(false);
        
        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts++;
            const delay = Math.min(30000, 1000 * Math.pow(2, reconnectAttempts));
            console.log(`[WebSocket] ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS} 秒后重连...`);
            setTimeout(connectWebSocket, delay);
        }
    };

    ws.onerror = (error) => {
        console.error('[WebSocket] 错误:', error);
    };
}

function handleMessage(type, data) {
    switch (type) {
        case 'INIT_DATA':
            if (data.waterQuality) updateWaterQuality(data.waterQuality);
            if (data.activity) updateActivity(data.activity);
            feedingPlans = data.feedingPlans || [];
            feedingLogs = data.feedingLogs || [];
            updatePlansList();
            updateLogsList();
            updateHardwareStatus(data.hardwareOnline);
            if (data.recommendation) updateRecommendation(data.recommendation);
            if (data.tanks) {
                allTanks = data.tanks;
                updateTankSelector();
            }
            if (data.currentTank) {
                currentTank = data.currentTank;
                tankSpecies = data.currentTank?.species || [];
                selectedSpeciesIds = [...tankSpecies];
                updateTankSpeciesSelector();
            }
            if (data.shares) {
                shareLinks = data.shares;
                updateShareLinksList();
            }
            if (data.alerts) {
                diseaseAlerts = data.alerts;
                updateDiseaseAlerts();
            }
            break;

        case 'WATER_QUALITY':
            updateWaterQuality(data);
            break;

        case 'ACTIVITY':
            updateActivity(data);
            break;

        case 'HARDWARE_STATUS':
            updateHardwareStatus(data.online);
            break;

        case 'PLAN_UPDATED':
            feedingPlans = data;
            updatePlansList();
            break;

        case 'FEEDING_STARTED':
            showNotification(`开始投喂: ${data.amount}g`, 'info');
            if (data.cooldown) {
                feedCooldown.isCooldown = true;
                feedCooldown.cooldownEndTime = Date.now() + data.cooldown;
                updateFeedButtonState();
            }
            fetchLogs();
            break;

        case 'FEEDING_CONFIRMED':
            showNotification(`投喂完成!`, 'success');
            fetchLogs();
            break;

        case 'RECOMMENDATION':
            updateRecommendation(data);
            break;

        case 'DISEASE_ALERT':
            diseaseAlerts.unshift(data);
            updateDiseaseAlerts();
            showNotification(`⚠️ 疾病预警: ${data.diseaseName}`, 'warning');
            break;

        case 'TANK_SWITCHED':
            currentTank = data.tank;
            if (data.waterQuality) updateWaterQuality(data.waterQuality);
            if (data.activity) updateActivity(data.activity);
            feedingPlans = data.feedingPlans || [];
            feedingLogs = data.feedingLogs || [];
            tankSpecies = data.tank?.species || [];
            selectedSpeciesIds = [...tankSpecies];
            updatePlansList();
            updateLogsList();
            updateTankSpeciesSelector();
            showNotification(`已切换到: ${data.tank.name}`, 'info');
            break;

        case 'TANKS_UPDATED':
            allTanks = data;
            updateTankSelector();
            renderTanksList();
            break;

        case 'SHARES_UPDATED':
            shareLinks = data;
            updateShareLinksList();
            break;
    }
}

function updateConnectionStatus(connected) {
    const statusEl = document.getElementById('connection-status');
    if (connected) {
        statusEl.className = 'status online';
        statusEl.innerHTML = '<span class="status-dot"></span>已连接';
    } else {
        statusEl.className = 'status offline';
        statusEl.innerHTML = '<span class="status-dot"></span>未连接';
    }
}

function updateHardwareStatus(online) {
    hardwareOnline = online;
    const statusEl = document.getElementById('hardware-status');
    if (online) {
        statusEl.className = 'status online';
        statusEl.innerHTML = '<span class="status-dot"></span>设备在线';
    } else {
        statusEl.className = 'status offline';
        statusEl.innerHTML = '<span class="status-dot"></span>设备离线';
    }
}

function updateWaterQuality(data) {
    currentWaterQuality = data;
    document.getElementById('temperature').textContent = data.temperature;
    document.getElementById('ph').textContent = data.ph;
    document.getElementById('ammonia').textContent = data.ammonia;
    document.getElementById('dissolved-oxygen').textContent = data.dissolvedOxygen;
    document.getElementById('nitrite').textContent = data.nitrite;
    document.getElementById('nitrate').textContent = data.nitrate;

    if (data.analysis) {
        const metricsGrid = document.getElementById('water-quality-grid');
        const prevIndicator = metricsGrid.querySelector('.water-status-indicator');
        if (prevIndicator) prevIndicator.remove();

        if (data.analysis.isWaterChange) {
            const indicator = document.createElement('div');
            indicator.className = 'recommendation-item water-status-indicator';
            indicator.innerHTML = '<strong>🔄 检测到换水操作</strong>';
            metricsGrid.parentElement.insertBefore(indicator, metricsGrid);
            showNotification('检测到换水操作，水质正在恢复', 'info');
        } else if (data.analysis.status === 'warning' && data.analysis.warnings?.length > 0) {
            const indicator = document.createElement('div');
            indicator.className = 'recommendation-item water-status-indicator warning';
            indicator.innerHTML = `<strong>⚠️ 水质告警:</strong> ${data.analysis.warnings[0]}`;
            metricsGrid.parentElement.insertBefore(indicator, metricsGrid);
        }
    }
}

function updateActivity(data) {
    currentActivity = data;
    document.getElementById('activity-level').textContent = data.activityLevel + '%';
    document.getElementById('fish-count').textContent = data.fishCount;
    document.getElementById('water-movement').textContent = data.waterMovement + '%';
    
    const activityFill = document.getElementById('activity-fill');
    activityFill.style.width = data.activityLevel + '%';
}

function updateRecommendation(rec) {
    const container = document.getElementById('recommendation-content');
    
    if (!rec || !rec.bestHours || rec.bestHours.length === 0) {
        container.innerHTML = '<p class="loading">正在收集数据进行分析...</p>';
        return;
    }

    let html = `<div class="recommendation-item">
        <strong>置信度:</strong> ${rec.confidence}%
    </div>`;

    rec.bestHours.forEach((hour, index) => {
        const timeStr = `${hour.hour.toString().padStart(2, '0')}:00`;
        html += `<div class="recommendation-item">
            <span class="time">#${index + 1} ${timeStr}</span>
            <span class="activity"> (活跃度: ${Math.round(hour.avgActivity)}%)</span>
        </div>`;
    });

    html += `<div class="recommendation-item">
        <strong>建议投喂量:</strong> 
        <span class="amount">${rec.suggestedAmount.toFixed(1)}g</span>
    </div>`;

    container.innerHTML = html;
}

function updatePlansList() {
    const container = document.getElementById('plans-list');
    
    if (feedingPlans.length === 0) {
        container.innerHTML = '<p class="empty">暂无投喂计划</p>';
        return;
    }

    let html = '';
    feedingPlans.forEach(plan => {
        html += `<div class="plan-item ${plan.enabled ? '' : 'disabled'}" data-id="${plan.id}">
            <div class="plan-info">
                <h4>${plan.name}</h4>
                <p>类型: ${plan.type === 'daily' ? '每天' : plan.type} | 时间: ${plan.time} | ${plan.amount}g</p>
            </div>
            <div class="plan-actions">
                <button class="btn btn-small ${plan.enabled ? 'btn-secondary' : 'btn-danger'}" 
                        onclick="togglePlan(${plan.id})">
                    ${plan.enabled ? '禁用' : '启用'}
                </button>
                <button class="btn btn-small btn-danger" onclick="deletePlan(${plan.id})">
                    删除
                </button>
            </div>
        </div>`;
    });

    container.innerHTML = html;
}

function updateLogsList() {
    const container = document.getElementById('logs-list');
    
    if (feedingLogs.length === 0) {
        container.innerHTML = '<p class="empty">暂无投喂记录</p>';
        return;
    }

    let html = '';
    feedingLogs.forEach(log => {
        const time = new Date(log.timestamp).toLocaleString('zh-CN');
        const source = log.source === 'scheduled' ? '定时投喂' : '手动投喂';
        html += `<div class="log-item ${log.source}">
            <div class="log-info">
                <p>${source} - ${log.planName || '即时'}</p>
                <span class="log-time">${time}</span>
            </div>
            <span class="log-amount">${log.amount}g</span>
        </div>`;
    });

    container.innerHTML = html;
}

async function fetchLogs() {
    try {
        const response = await fetch('/api/logs');
        feedingLogs = await response.json();
        updateLogsList();
    } catch (e) {
        console.error('获取日志失败:', e);
    }
}

async function addPlan() {
    const name = document.getElementById('plan-name').value.trim();
    const type = document.getElementById('plan-type').value;
    const time = document.getElementById('plan-time').value;
    const amount = parseFloat(document.getElementById('plan-amount').value);

    if (!name || !time || isNaN(amount)) {
        showNotification('请填写完整的计划信息', 'error');
        return;
    }

    try {
        const response = await fetch('/api/plans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, type, time, amount })
        });

        if (response.ok) {
            document.getElementById('plan-name').value = '';
            document.getElementById('plan-time').value = '';
            document.getElementById('plan-amount').value = '3';
            showNotification('投喂计划已添加', 'success');
        } else {
            showNotification('添加计划失败', 'error');
        }
    } catch (e) {
        console.error('添加计划失败:', e);
        showNotification('添加计划失败', 'error');
    }
}

async function togglePlan(id) {
    const plan = feedingPlans.find(p => p.id === id);
    if (!plan) return;

    try {
        const response = await fetch(`/api/plans/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: !plan.enabled })
        });

        if (response.ok) {
            showNotification('计划状态已更新', 'success');
        }
    } catch (e) {
        console.error('更新计划失败:', e);
        showNotification('更新计划失败', 'error');
    }
}

async function deletePlan(id) {
    if (!confirm('确定要删除这个投喂计划吗?')) return;

    try {
        const response = await fetch(`/api/plans/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            showNotification('计划已删除', 'success');
        }
    } catch (e) {
        console.error('删除计划失败:', e);
        showNotification('删除计划失败', 'error');
    }
}

async function feedNow() {
    const btn = document.getElementById('feed-now-btn');
    
    if (feedCooldown.isCooldown) {
        showNotification('投喂冷却中，请稍后再试', 'error');
        return;
    }

    const amount = parseFloat(document.getElementById('feed-amount').value);
    if (isNaN(amount) || amount < 1 || amount > 10) {
        showNotification('投喂量应在 1-10g 之间', 'error');
        return;
    }

    const requestId = generateRequestId();

    try {
        const response = await fetch('/api/feed-now', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount, requestId })
        });

        if (response.status === 429) {
            const result = await response.json();
            if (result.reason === 'cooldown') {
                const remaining = Math.ceil(result.remaining / 1000);
                showNotification(`冷却中，请等待 ${remaining} 秒`, 'error');
            } else {
                showNotification('请求过于频繁', 'error');
            }
            return;
        }

        const result = await response.json();
        if (result.success) {
            showNotification('投喂指令已发送', 'info');
        } else {
            showNotification('设备离线，指令已排队', 'info');
        }
    } catch (e) {
        console.error('投喂失败:', e);
        showNotification('投喂失败', 'error');
    }
}

function showNotification(message, type = 'info') {
    const notification = document.getElementById('notification');
    notification.textContent = message;
    notification.className = `notification show ${type}`;
    
    setTimeout(() => {
        notification.classList.remove('show');
    }, 3000);
}

function updateTankSelector() {
    const select = document.getElementById('tank-select');
    if (!select || !allTanks) return;

    select.innerHTML = '';
    allTanks.forEach(tank => {
        const option = document.createElement('option');
        option.value = tank.id;
        option.textContent = tank.name;
        if (currentTank && tank.id === currentTank.id) {
            option.selected = true;
        }
        select.appendChild(option);
    });
}

async function switchTank(tankId) {
    try {
        const response = await fetch(`/api/tanks/${tankId}/switch`, { method: 'POST' });
        if (!response.ok) {
            showNotification('切换鱼缸失败', 'error');
        }
    } catch (e) {
        console.error('切换鱼缸失败:', e);
        showNotification('切换鱼缸失败', 'error');
    }
}

function renderTanksList() {
    const container = document.getElementById('tanks-list');
    
    if (!allTanks || allTanks.length === 0) {
        container.innerHTML = '<p class="empty">暂无鱼缸</p>';
        return;
    }

    let html = '';
    allTanks.forEach(tank => {
        const isCurrent = currentTank && tank.id === currentTank.id;
        html += `<div class="tank-list-item" style="border-left: 4px solid ${isCurrent ? '#0d6187' : '#ddd'}">
            <div class="tank-list-info">
                <h4>${tank.name} ${isCurrent ? '<span style="color:#0d6187;font-size:12px;">（当前）</span>' : ''}</h4>
                <p>位置: ${tank.location || '-'} | 容量: ${tank.capacity}L</p>
                <p>目标温度: ${tank.settings?.targetTemp || 26}°C | 目标pH: ${tank.settings?.targetPh || 7.2}</p>
            </div>
            <div class="tank-list-actions">
                ${!isCurrent ? `<button class="btn-edit" onclick="switchTank(${tank.id})">切换</button>` : ''}
                <button class="btn-edit" onclick="openTankModal(${tank.id})">编辑</button>
                ${allTanks.length > 1 ? `<button class="btn-danger" onclick="deleteTank(${tank.id})">删除</button>` : ''}
            </div>
        </div>`;
    });

    container.innerHTML = html;
}

let editingTankId = null;

function openTankModal(tankId = null) {
    const modal = document.getElementById('tank-modal');
    const title = document.getElementById('tank-modal-title');
    
    editingTankId = tankId;
    
    if (tankId) {
        const tank = allTanks.find(t => t.id === tankId);
        if (tank) {
            title.textContent = '编辑鱼缸';
            document.getElementById('modal-tank-name').value = tank.name;
            document.getElementById('modal-tank-location').value = tank.location || '';
            document.getElementById('modal-tank-capacity').value = tank.capacity;
            document.getElementById('modal-tank-temp').value = tank.settings?.targetTemp || 26;
            document.getElementById('modal-tank-ph').value = tank.settings?.targetPh || 7.2;
            document.getElementById('modal-tank-description').value = tank.description || '';
        }
    } else {
        title.textContent = '添加鱼缸';
        document.getElementById('modal-tank-name').value = '';
        document.getElementById('modal-tank-location').value = '';
        document.getElementById('modal-tank-capacity').value = 100;
        document.getElementById('modal-tank-temp').value = 26;
        document.getElementById('modal-tank-ph').value = 7.2;
        document.getElementById('modal-tank-description').value = '';
    }
    
    modal.classList.add('active');
}

function closeTankModal() {
    document.getElementById('tank-modal').classList.remove('active');
    editingTankId = null;
}

async function saveTank() {
    const name = document.getElementById('modal-tank-name').value.trim();
    if (!name) {
        showNotification('请输入鱼缸名称', 'error');
        return;
    }

    const tankData = {
        name,
        location: document.getElementById('modal-tank-location').value.trim(),
        capacity: parseInt(document.getElementById('modal-tank-capacity').value),
        description: document.getElementById('modal-tank-description').value.trim(),
        settings: {
            targetTemp: parseFloat(document.getElementById('modal-tank-temp').value),
            targetPh: parseFloat(document.getElementById('modal-tank-ph').value)
        }
    };

    try {
        let response;
        if (editingTankId) {
            response = await fetch(`/api/tanks/${editingTankId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(tankData)
            });
        } else {
            response = await fetch('/api/tanks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(tankData)
            });
        }

        if (response.ok) {
            closeTankModal();
            showNotification(editingTankId ? '鱼缸已更新' : '鱼缸已添加', 'success');
        } else {
            showNotification('保存失败', 'error');
        }
    } catch (e) {
        console.error('保存鱼缸失败:', e);
        showNotification('保存失败', 'error');
    }
}

async function deleteTank(tankId) {
    if (!confirm('确定要删除这个鱼缸吗？所有相关数据将被清除。')) return;

    try {
        const response = await fetch(`/api/tanks/${tankId}`, { method: 'DELETE' });
        if (response.ok) {
            showNotification('鱼缸已删除', 'success');
        } else {
            showNotification('删除失败', 'error');
        }
    } catch (e) {
        console.error('删除鱼缸失败:', e);
        showNotification('删除失败', 'error');
    }
}

async function loadAllSpecies() {
    try {
        const response = await fetch('/api/species');
        allSpecies = await response.json();
        renderSpeciesList();
        updateTankSpeciesSelector();
    } catch (e) {
        console.error('加载鱼类列表失败:', e);
    }
}

function updateTankSpeciesSelector() {
    const container = document.getElementById('tank-species-selector');
    if (!container || !allSpecies.length) {
        container.innerHTML = '<p class="empty">暂无数据</p>';
        return;
    }

    let html = '';
    allSpecies.forEach(species => {
        const isSelected = selectedSpeciesIds.includes(species.id);
        html += `<div class="species-chip ${isSelected ? 'selected' : ''}" 
                    onclick="toggleSpeciesSelection('${species.id}')">
            ${species.emoji} ${species.name}
        </div>`;
    });

    container.innerHTML = html;
}

function toggleSpeciesSelection(speciesId) {
    const index = selectedSpeciesIds.indexOf(speciesId);
    if (index > -1) {
        selectedSpeciesIds.splice(index, 1);
    } else {
        selectedSpeciesIds.push(speciesId);
    }
    updateTankSpeciesSelector();
    loadFoodRecommendation();
}

async function saveTankSpecies() {
    if (!currentTank) {
        showNotification('请先选择鱼缸', 'error');
        return;
    }

    try {
        const response = await fetch(`/api/tanks/${currentTank.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ species: selectedSpeciesIds })
        });

        if (response.ok) {
            tankSpecies = [...selectedSpeciesIds];
            showNotification('品种配置已保存', 'success');
        } else {
            showNotification('保存失败', 'error');
        }
    } catch (e) {
        console.error('保存品种失败:', e);
        showNotification('保存失败', 'error');
    }
}

async function loadFoodRecommendation() {
    const container = document.getElementById('food-recommendation');
    
    if (!currentTank || selectedSpeciesIds.length === 0) {
        container.innerHTML = '<p class="empty">请先选择鱼缸中的鱼品种...</p>';
        return;
    }

    try {
        const response = await fetch(`/api/tanks/${currentTank.id}/food-recommendation`);
        const recommendations = await response.json();

        if (!recommendations || recommendations.length === 0) {
            container.innerHTML = '<p class="empty">暂无推荐</p>';
            return;
        }

        let html = '<div class="food-recommendation">';
        recommendations.forEach(rec => {
            html += `<div class="food-item">
                <div>
                    <strong>${rec.speciesName}</strong>
                    <p style="margin:5px 0;font-size:13px;color:#666;">${rec.food.description}</p>
                </div>
                <div style="text-align:right;">
                    <p style="margin:0;color:#0d6187;font-weight:bold;">${rec.food.brand}</p>
                    <p style="margin:0;font-size:13px;color:#666;">${rec.food.recommendation}</p>
                </div>
            </div>`;
        });
        html += '</div>';
        container.innerHTML = html;
    } catch (e) {
        console.error('加载鱼粮推荐失败:', e);
        container.innerHTML = '<p class="empty">加载失败</p>';
    }
}

function renderSpeciesList() {
    const container = document.getElementById('species-list');
    
    if (!allSpecies || allSpecies.length === 0) {
        container.innerHTML = '<p class="empty">暂无数据</p>';
        return;
    }

    let html = '';
    allSpecies.forEach(species => {
        html += `<div class="species-card">
            <div class="species-info">
                <span class="species-emoji">${species.emoji}</span>
                <div>
                    <div class="species-name">${species.name}</div>
                    <div class="species-detail">水温: ${species.preferredTemp.min}-${species.preferredTemp.max}°C | pH: ${species.preferredPh.min}-${species.preferredPh.max}</div>
                    <div class="species-detail">常见疾病: ${species.commonDiseases.join('、')}</div>
                </div>
            </div>
        </div>`;
    });

    container.innerHTML = html;
}

function updateDiseaseAlerts() {
    const container = document.getElementById('disease-alerts');
    const badge = document.getElementById('alert-badge');
    
    const activeAlerts = diseaseAlerts.filter(a => !a.acknowledged);
    
    if (activeAlerts.length === 0) {
        container.innerHTML = '<p class="empty">暂无预警，鱼缸状态良好！</p>';
        badge.style.display = 'none';
        return;
    }

    badge.textContent = activeAlerts.length;
    badge.style.display = 'inline';

    let html = '';
    activeAlerts.forEach(alert => {
        const isCritical = alert.severity === 'critical' || alert.confidence > 0.7;
        html += `<div class="disease-alert ${isCritical ? 'critical' : ''}">
            <div class="disease-alert-header">
                <span class="disease-name">
                    ${isCritical ? '🚨' : '⚠️'} ${alert.diseaseName}
                </span>
                <span class="disease-confidence">置信度: ${Math.round(alert.confidence * 100)}%</span>
            </div>
            <div class="disease-symptoms">
                <strong>症状:</strong> ${alert.detectedSymptoms.join('、')}
            </div>
            ${alert.diseaseInfo?.treatment ? `
                <div class="disease-treatment">
                    <h5>💊 治疗建议</h5>
                    ${alert.diseaseInfo.treatment.map(t => `<p>• ${t}</p>`).join('')}
                </div>
            ` : ''}
            <div class="alert-actions">
                <button class="btn-acknowledge" onclick="acknowledgeAlert('${alert.id}')">
                    已查看
                </button>
            </div>
        </div>`;
    });

    container.innerHTML = html;
}

async function acknowledgeAlert(alertId) {
    try {
        const response = await fetch(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' });
        if (response.ok) {
            const alert = diseaseAlerts.find(a => a.id === alertId);
            if (alert) alert.acknowledged = true;
            updateDiseaseAlerts();
            showNotification('预警已确认', 'info');
        }
    } catch (e) {
        console.error('确认预警失败:', e);
    }
}

async function searchDisease() {
    const symptomInput = document.getElementById('symptom-input').value.trim();
    const container = document.getElementById('disease-search-results');
    
    if (!symptomInput) {
        showNotification('请输入症状', 'error');
        return;
    }

    try {
        const response = await fetch('/api/diseases', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ symptoms: symptomInput.split(/[,，]/).map(s => s.trim()).filter(s => s) })
        });

        const results = await response.json();

        if (!results || results.length === 0) {
            container.innerHTML = '<p class="empty">未找到匹配的疾病</p>';
            return;
        }

        let html = '';
        results.forEach(result => {
            html += `<div class="disease-alert">
                <div class="disease-alert-header">
                    <span class="disease-name">${result.disease.name}</span>
                    <span class="disease-confidence">匹配度: ${Math.round(result.confidence * 100)}%</span>
                </div>
                <div class="disease-symptoms">
                    <strong>常见症状:</strong> ${result.disease.symptoms.join('、')}
                </div>
                ${result.disease.treatment ? `
                    <div class="disease-treatment">
                        <h5>💊 治疗建议</h5>
                        ${result.disease.treatment.map(t => `<p>• ${t}</p>`).join('')}
                    </div>
                ` : ''}
            </div>`;
        });

        container.innerHTML = html;
    } catch (e) {
        console.error('搜索疾病失败:', e);
        showNotification('搜索失败', 'error');
    }
}

function updateSharePermissionUI() {
    const permission = document.getElementById('share-permission').value;
    const tempFeedOptions = document.getElementById('temp-feed-options');
    tempFeedOptions.style.display = permission === 'temporary_feeder' ? 'block' : 'none';
}

async function createShare() {
    if (!currentTank) {
        showNotification('请先选择鱼缸', 'error');
        return;
    }

    const permissionGroup = document.getElementById('share-permission').value;
    const durationValue = document.getElementById('share-duration').value;
    const friendName = document.getElementById('share-friend-name').value.trim();
    const maxFeeds = permissionGroup === 'temporary_feeder' 
        ? parseInt(document.getElementById('share-max-feeds').value) 
        : null;

    const body = {
        tankId: currentTank.id,
        permissionGroup,
        friendName: friendName || undefined,
        maxFeeds
    };

    if (durationValue) {
        body.expiresAt = new Date(Date.now() + parseInt(durationValue)).toISOString();
    }

    try {
        let url = '/api/shares';
        if (permissionGroup === 'temporary_feeder') {
            url = '/api/shares/temporary-feed';
        }

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        if (response.ok) {
            const share = await response.json();
            showNotification('分享链接已创建', 'success');
            
            const shareUrl = `${window.location.origin}/share/${share.code}`;
            copyToClipboard(shareUrl);
        } else {
            showNotification('创建分享失败', 'error');
        }
    } catch (e) {
        console.error('创建分享失败:', e);
        showNotification('创建分享失败', 'error');
    }
}

function updateShareLinksList() {
    const container = document.getElementById('share-links-list');
    
    if (!shareLinks || shareLinks.length === 0) {
        container.innerHTML = '<p class="empty">暂无分享链接</p>';
        return;
    }

    const permissionLabels = {
        viewer: '仅观看',
        feeder: '可投喂',
        temporary_feeder: '临时投喂'
    };

    let html = '';
    shareLinks.forEach(share => {
        const isExpired = share.expiresAt && new Date(share.expiresAt) < new Date();
        const isUsedUp = share.maxFeeds !== null && share.feedsUsed >= share.maxFeeds;
        const isActive = share.active && !isExpired && !isUsedUp;

        html += `<div class="share-card" style="opacity: ${isActive ? 1 : 0.6}">
            <div class="share-header">
                <span class="share-code">${share.code}</span>
                <button class="btn-copy" onclick="copyShareLink('${share.code}')">复制链接</button>
            </div>
            <div class="share-permissions">
                <p><strong>鱼缸:</strong> ${share.tankName || '-'} | <strong>权限:</strong> ${permissionLabels[share.permissionGroup] || share.permissionGroup}</p>
                ${share.friendName ? `<p><strong>朋友:</strong> ${share.friendName}</p>` : ''}
                <p>创建时间: ${new Date(share.createdAt).toLocaleString('zh-CN')}</p>
                ${share.expiresAt ? `<p>过期时间: ${new Date(share.expiresAt).toLocaleString('zh-CN')}</p>` : ''}
                ${share.maxFeeds !== null ? `<p>投喂次数: ${share.feedsUsed}/${share.maxFeeds}</p>` : ''}
                <p style="margin-top:8px;">
                    状态: <span style="color:${isActive ? '#28a745' : '#dc3545'}">
                        ${isActive ? '有效' : (isExpired ? '已过期' : (isUsedUp ? '次数用尽' : '已停用'))}
                    </span>
                </p>
            </div>
            <div class="alert-actions" style="margin-top:10px;">
                ${isActive ? `<button class="btn-danger" onclick="revokeShare('${share.code}')">撤销</button>` : ''}
            </div>
        </div>`;
    });

    container.innerHTML = html;
}

async function copyShareLink(code) {
    const url = `${window.location.origin}/share/${code}`;
    copyToClipboard(url);
}

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        const toast = document.getElementById('copied-toast');
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2000);
    }).catch(() => {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        
        const toast = document.getElementById('copied-toast');
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2000);
    });
}

async function revokeShare(code) {
    if (!confirm('确定要撤销这个分享链接吗？朋友将无法再访问。')) return;

    try {
        const response = await fetch(`/api/shares/${code}`, { method: 'DELETE' });
        if (response.ok) {
            showNotification('分享链接已撤销', 'success');
        } else {
            showNotification('撤销失败', 'error');
        }
    } catch (e) {
        console.error('撤销分享失败:', e);
        showNotification('撤销失败', 'error');
    }
}

function initNavTabs() {
    const tabs = document.querySelectorAll('.nav-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            const tabName = tab.dataset.tab;
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });
            document.getElementById(`tab-${tabName}`).classList.add('active');
        });
    });
}

class FishTankAnimation {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.fishes = [];
        this.bubbles = [];
        this.plants = [];
        this.time = 0;
        
        this.targetActivityLevel = 50;
        this.currentActivityMultiplier = 1.0;
        this.activitySmoothingFactor = 0.03;
        this.lastActivityUpdate = Date.now();
        
        this.resize();
        window.addEventListener('resize', () => this.resize());
        
        this.initFishes();
        this.initPlants();
        this.animate();
    }

    updateActivityMultiplier() {
        const target = (currentActivity?.activityLevel || 50) / 50;
        this.targetActivityLevel = target;
        
        const diff = target - this.currentActivityMultiplier;
        this.currentActivityMultiplier += diff * this.activitySmoothingFactor;
        
        return this.currentActivityMultiplier;
    }

    resize() {
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
        this.width = this.canvas.width;
        this.height = this.canvas.height;
    }

    initFishes() {
        const colors = ['#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3', '#F38181', '#AA96DA'];
        const sizes = [12, 15, 18, 20, 10, 8];
        
        for (let i = 0; i < 8; i++) {
            this.fishes.push({
                x: Math.random() * this.width,
                y: Math.random() * this.height * 0.7 + this.height * 0.1,
                size: sizes[i % sizes.length],
                color: colors[i % colors.length],
                baseSpeedX: (Math.random() * 1.5 + 0.5) * (Math.random() > 0.5 ? 1 : -1),
                baseSpeedY: (Math.random() - 0.5) * 0.8,
                direction: Math.random() > 0.5 ? 1 : -1,
                tailAngle: 0,
                targetDirection: 1,
                changeDirectionTimer: 0
            });
        }
    }

    initPlants() {
        for (let i = 0; i < 5; i++) {
            this.plants.push({
                x: (i + 1) * (this.width / 6),
                segments: [],
                baseY: this.height - 20,
                height: 80 + Math.random() * 60
            });

            const plant = this.plants[i];
            for (let j = 0; j < 8; j++) {
                plant.segments.push({
                    length: plant.height / 8,
                    angle: 0,
                    targetAngle: 0,
                    currentAngle: 0
                });
            }
        }
    }

    addBubble() {
        if (Math.random() > 0.98) {
            this.bubbles.push({
                x: Math.random() * this.width,
                y: this.height,
                size: Math.random() * 4 + 2,
                speed: (Math.random() * 1 + 0.5) * this.currentActivityMultiplier
            });
        }
    }

    updateFishes() {
        const activityMultiplier = this.updateActivityMultiplier();

        this.fishes.forEach(fish => {
            fish.x += fish.baseSpeedX * fish.direction * activityMultiplier;
            fish.y += fish.baseSpeedY * activityMultiplier;
            fish.tailAngle += 0.15 * activityMultiplier;

            if (fish.x < -50 || fish.x > this.width + 50) {
                fish.direction *= -1;
                fish.baseSpeedX = (Math.random() * 1.5 + 0.5) * (Math.random() > 0.5 ? 1 : -1);
            }

            if (fish.y < this.height * 0.1 || fish.y > this.height * 0.85) {
                fish.baseSpeedY *= -1;
            }

            if (Math.random() > 0.99) {
                fish.baseSpeedY = (Math.random() - 0.5) * 0.8;
            }

            if (Math.random() > 0.995) {
                fish.direction *= -1;
            }
        });
    }

    updateBubbles() {
        this.bubbles = this.bubbles.filter(bubble => {
            bubble.y -= bubble.speed;
            bubble.x += Math.sin(bubble.y * 0.05) * 0.5;
            return bubble.y > -10;
        });
    }

    updatePlants() {
        this.time += 0.02 * this.currentActivityMultiplier;
        this.plants.forEach(plant => {
            plant.segments.forEach((seg, i) => {
                seg.targetAngle = Math.sin(this.time + i * 0.3 + plant.x * 0.01) * 0.2;
                const diff = seg.targetAngle - seg.currentAngle;
                seg.currentAngle += diff * 0.1;
                seg.angle = seg.currentAngle;
            });
        });
    }

    drawWater() {
        const gradient = this.ctx.createLinearGradient(0, 0, 0, this.height);
        gradient.addColorStop(0, '#0a4a6e');
        gradient.addColorStop(0.5, '#0d6187');
        gradient.addColorStop(1, '#0a3d5c');
        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(0, 0, this.width, this.height);

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        this.ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
            this.ctx.beginPath();
            this.ctx.moveTo(0, (this.height / 5) * i + Math.sin(this.time + i) * 10);
            for (let x = 0; x < this.width; x += 50) {
                this.ctx.lineTo(x, (this.height / 5) * i + Math.sin(this.time + x * 0.02 + i) * 10);
            }
            this.ctx.stroke();
        }
    }

    drawGravel() {
        this.ctx.fillStyle = '#3d2817';
        this.ctx.fillRect(0, this.height - 30, this.width, 30);
        
        this.ctx.fillStyle = '#5d3a1a';
        for (let i = 0; i < 50; i++) {
            const x = (i / 50) * this.width + Math.random() * 10;
            const y = this.height - 30 + Math.random() * 20;
            this.ctx.beginPath();
            this.ctx.arc(x, y, Math.random() * 4 + 2, 0, Math.PI * 2);
            this.ctx.fill();
        }
    }

    drawPlants() {
        this.plants.forEach(plant => {
            this.ctx.strokeStyle = '#2d5a27';
            this.ctx.lineWidth = 4;
            this.ctx.lineCap = 'round';

            let x = plant.x;
            let y = plant.baseY;

            plant.segments.forEach((seg, i) => {
                const nextX = x + Math.sin(seg.angle) * seg.length;
                const nextY = y - Math.cos(seg.angle) * seg.length;

                this.ctx.beginPath();
                this.ctx.moveTo(x, y);
                this.ctx.lineTo(nextX, nextY);
                this.ctx.stroke();

                x = nextX;
                y = nextY;

                if (i === plant.segments.length - 1) {
                    this.ctx.fillStyle = '#3d7a37';
                    this.ctx.beginPath();
                    this.ctx.arc(x, y, 8, 0, Math.PI * 2);
                    this.ctx.fill();
                }
            });
        });
    }

    drawFish(fish) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(fish.x, fish.y);
        ctx.scale(fish.direction, 1);

        ctx.fillStyle = fish.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, fish.size, fish.size * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        const tailWave = Math.sin(fish.tailAngle) * 0.3;
        ctx.save();
        ctx.translate(-fish.size * 0.8, 0);
        ctx.rotate(tailWave);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-fish.size * 0.8, -fish.size * 0.5);
        ctx.lineTo(-fish.size * 0.6, 0);
        ctx.lineTo(-fish.size * 0.8, fish.size * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.arc(fish.size * 0.5, -fish.size * 0.15, fish.size * 0.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'black';
        ctx.beginPath();
        ctx.arc(fish.size * 0.55, -fish.size * 0.15, fish.size * 0.08, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    drawBubbles() {
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        this.bubbles.forEach(bubble => {
            this.ctx.beginPath();
            this.ctx.arc(bubble.x, bubble.y, bubble.size, 0, Math.PI * 2);
            this.ctx.fill();

            this.ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
            this.ctx.beginPath();
            this.ctx.arc(bubble.x - bubble.size * 0.3, bubble.y - bubble.size * 0.3, bubble.size * 0.3, 0, Math.PI * 2);
            this.ctx.fill();
        });
    }

    animate() {
        this.ctx.clearRect(0, 0, this.width, this.height);
        
        this.drawWater();
        this.drawGravel();
        this.drawPlants();
        
        this.addBubble();
        this.updateBubbles();
        this.drawBubbles();

        this.updateFishes();
        this.updatePlants();
        this.fishes.forEach(fish => this.drawFish(fish));

        requestAnimationFrame(() => this.animate());
    }
}

function updateCameraTime() {
    const timeEl = document.getElementById('camera-time');
    if (timeEl) {
        timeEl.textContent = new Date().toLocaleString('zh-CN');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    connectWebSocket();
    new FishTankAnimation('fish-tank');
    initNavTabs();
    loadAllSpecies();
    
    document.getElementById('feed-now-btn').addEventListener('click', feedNow);
    document.getElementById('add-plan-btn').addEventListener('click', addPlan);
    document.getElementById('save-species-btn').addEventListener('click', saveTankSpecies);
    document.getElementById('search-disease-btn').addEventListener('click', searchDisease);
    document.getElementById('create-share-btn').addEventListener('click', createShare);
    document.getElementById('save-tank-btn').addEventListener('click', saveTank);
    document.getElementById('add-tank-btn').addEventListener('click', () => openTankModal());
    document.getElementById('share-permission').addEventListener('change', updateSharePermissionUI);
    
    document.getElementById('tank-select').addEventListener('change', (e) => {
        switchTank(parseInt(e.target.value));
    });

    updateCameraTime();
    setInterval(updateCameraTime, 1000);
});
