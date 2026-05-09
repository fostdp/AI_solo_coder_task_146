const WebSocket = require('ws');

const SERVER_URL = 'ws://localhost:8080/?type=hardware';
const HARDWARE_ID = 'FISH-FEEDER-001';

let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;

const hardwareFeedingState = {
    isFeeding: false,
    processedRequestIds: new Set(),
    lastFeedingTime: 0,
    cooldownMs: 3000
};

let baseWaterQuality = {
    temperature: 26.5,
    ph: 7.2,
    ammonia: 0.15,
    nitrite: 0.02,
    nitrate: 25,
    dissolvedOxygen: 7.5,
    turbidity: 2.3
};

let baseActivity = {
    activityLevel: 60,
    fishCount: 8,
    waterMovement: 50
};

function randomVariation(base, range) {
    return base + (Math.random() * range * 2 - range);
}

function generateWaterQualityData() {
    const hour = new Date().getHours();
    let tempVariation = 0;
    if (hour >= 6 && hour < 18) {
        tempVariation = (hour - 12) / 6 * 1.5;
    }

    return {
        hardwareId: HARDWARE_ID,
        temperature: parseFloat(randomVariation(baseWaterQuality.temperature + tempVariation, 0.5).toFixed(1)),
        ph: parseFloat(randomVariation(baseWaterQuality.ph, 0.15).toFixed(2)),
        ammonia: parseFloat(randomVariation(baseWaterQuality.ammonia, 0.05).toFixed(3)),
        nitrite: parseFloat(randomVariation(baseWaterQuality.nitrite, 0.01).toFixed(3)),
        nitrate: parseFloat(randomVariation(baseWaterQuality.nitrate, 5).toFixed(1)),
        dissolvedOxygen: parseFloat(randomVariation(baseWaterQuality.dissolvedOxygen, 0.5).toFixed(1)),
        turbidity: parseFloat(randomVariation(baseWaterQuality.turbidity, 0.5).toFixed(1))
    };
}

function generateActivityData() {
    const hour = new Date().getHours();
    let activityMultiplier = 1;
    
    if (hour >= 6 && hour < 12) {
        activityMultiplier = 1.5 + Math.random() * 0.5;
    } else if (hour >= 12 && hour < 18) {
        activityMultiplier = 1.0 + Math.random() * 0.3;
    } else if (hour >= 18 && hour < 22) {
        activityMultiplier = 1.3 + Math.random() * 0.4;
    } else {
        activityMultiplier = 0.3 + Math.random() * 0.2;
    }

    return {
        hardwareId: HARDWARE_ID,
        activityLevel: Math.min(100, Math.max(0, 
            parseFloat(randomVariation(baseActivity.activityLevel * activityMultiplier, 15).toFixed(0))
        )),
        fishCount: baseActivity.fishCount + Math.floor(Math.random() * 3) - 1,
        waterMovement: parseFloat(randomVariation(baseActivity.waterMovement, 10).toFixed(0))
    };
}

function executeFeeding(data) {
    const now = Date.now();

    if (data.requestId && hardwareFeedingState.processedRequestIds.has(data.requestId)) {
        console.log(`[防重复] 已处理的请求ID: ${data.requestId}，跳过`);
        return;
    }

    if (hardwareFeedingState.isFeeding) {
        console.log(`[防重复] 正在投喂中，跳过重复指令`);
        return;
    }

    if (now - hardwareFeedingState.lastFeedingTime < hardwareFeedingState.cooldownMs) {
        console.log(`[防重复] 硬件冷却中，跳过重复指令`);
        return;
    }

    if (data.requestId) {
        hardwareFeedingState.processedRequestIds.add(data.requestId);
        setTimeout(() => {
            hardwareFeedingState.processedRequestIds.delete(data.requestId);
        }, 10000);
    }

    hardwareFeedingState.isFeeding = true;
    hardwareFeedingState.lastFeedingTime = now;

    console.log(`\n[投喂执行] 收到投喂指令: ${data.amount}g`);
    console.log(`[投喂执行] 启动投喂电机...`);
    
    setTimeout(() => {
        console.log(`[投喂执行] 投喂完成，投放了 ${data.amount}g 鱼食`);
        hardwareFeedingState.isFeeding = false;
        
        baseWaterQuality.ammonia = Math.min(1.0, baseWaterQuality.ammonia + 0.02);
        baseWaterQuality.nitrate = Math.min(50, baseWaterQuality.nitrate + 1);
        baseActivity.activityLevel = Math.min(100, baseActivity.activityLevel + 20);
        
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'FEEDING_CONFIRMED',
                data: {
                    hardwareId: HARDWARE_ID,
                    success: true,
                    amount: data.amount,
                    requestId: data.requestId,
                    timestamp: new Date().toISOString()
                }
            }));
        }
    }, 2000);
}

function connect() {
    console.log(`[连接] 正在连接到服务器: ${SERVER_URL}`);
    
    ws = new WebSocket(SERVER_URL);

    ws.on('open', () => {
        console.log('[连接] 硬件设备已连接到服务器');
        reconnectAttempts = 0;
        
        startDataReporting();
    });

    ws.on('message', (message) => {
        try {
            const { type, data } = JSON.parse(message);
            
            if (type === 'FEED') {
                executeFeeding(data);
            }
        } catch (e) {
            console.error('[错误] 消息解析失败:', e);
        }
    });

    ws.on('close', () => {
        console.log('[连接] 与服务器断开连接');
        stopDataReporting();
        
        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts++;
            const delay = Math.min(30000, 1000 * Math.pow(2, reconnectAttempts));
            console.log(`[重连] ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS} 秒后重连...`);
            setTimeout(connect, delay);
        } else {
            console.log('[重连] 达到最大重连次数，停止尝试');
        }
    });

    ws.on('error', (error) => {
        console.error('[错误] WebSocket 错误:', error.message);
    });
}

let waterQualityInterval = null;
let activityInterval = null;

function startDataReporting() {
    console.log('[数据上报] 开始定时上报数据...');
    
    waterQualityInterval = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
            const data = generateWaterQualityData();
            console.log(`[水质上报] 温度:${data.temperature}°C pH:${data.ph} 氨氮:${data.ammonia}ppm`);
            ws.send(JSON.stringify({ type: 'WATER_QUALITY', data }));
        }
    }, 5000);

    activityInterval = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
            const data = generateActivityData();
            console.log(`[活动量上报] 活跃度:${data.activityLevel}% 鱼数:${data.fishCount}`);
            ws.send(JSON.stringify({ type: 'ACTIVITY', data }));
        }
    }, 3000);
}

function stopDataReporting() {
    if (waterQualityInterval) {
        clearInterval(waterQualityInterval);
        waterQualityInterval = null;
    }
    if (activityInterval) {
        clearInterval(activityInterval);
        activityInterval = null;
    }
}

process.on('SIGINT', () => {
    console.log('\n[退出] 正在关闭硬件模拟器...');
    stopDataReporting();
    if (ws) {
        ws.close();
    }
    process.exit(0);
});

console.log('========================================');
console.log('  智能鱼缸投喂器 - 硬件模拟器');
console.log('  设备ID: ' + HARDWARE_ID);
console.log('========================================');
connect();
