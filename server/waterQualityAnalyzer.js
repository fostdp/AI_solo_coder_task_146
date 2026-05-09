const THRESHOLDS = {
    temperature: { min: 18, max: 32, optimal: [24, 28], badChange: 2, changeWindow: 5 },
    ph: { min: 6.0, max: 9.0, optimal: [6.8, 7.8], badChange: 0.5, changeWindow: 5 },
    ammonia: { max: 0.5, danger: 1.0, badChange: 0.2, goodChange: 0.1 },
    nitrite: { max: 0.2, danger: 0.5, badChange: 0.1, goodChange: 0.05 },
    nitrate: { max: 40, danger: 80, badChange: 10, goodChange: 5 },
    dissolvedOxygen: { min: 5.0, optimal: [7.0, 9.0], badChange: 1.0, changeWindow: 5 },
    turbidity: { max: 5.0, danger: 10, badChange: 1.0, goodChange: 0.5 }
};

const WATER_CHANGE_GOOD_PARAMS = ['ammonia', 'nitrite', 'nitrate', 'turbidity', 'dissolvedOxygen'];
const MIN_GOOD_CHANGES_FOR_WATER_CHANGE = 3;
const MIN_TOTAL_GOOD_CHANGE = 5;
const WATER_CHANGE_RECOVERY_MS = 60000;

const PARAM_NAMES = {
    ammonia: '氨氮',
    nitrite: '亚硝酸盐',
    nitrate: '硝酸盐',
    turbidity: '浊度',
    dissolvedOxygen: '溶解氧',
    temperature: '温度',
    ph: 'pH值'
};

function createWaterQualityAnalyzer() {
    let state = {
        lastRecord: null,
        waterChangeDetected: false,
        waterChangeStartTime: 0,
        lastAnalysis: {}
    };

    function reset() {
        state = {
            lastRecord: null,
            waterChangeDetected: false,
            waterChangeStartTime: 0,
            lastAnalysis: {}
        };
    }

    function analyze(newRecord, currentTime = Date.now()) {
        const analysis = {
            warnings: [],
            isWaterChange: false,
            status: 'normal',
            details: {}
        };

        if (!state.lastRecord) {
            state.lastRecord = { ...newRecord };
            return analysis;
        }

        const waterChangeDetectedBefore = state.waterChangeDetected;

        const last = state.lastRecord;
        const goodChanges = [];
        const badChanges = [];

        Object.keys(THRESHOLDS).forEach(param => {
            const threshold = THRESHOLDS[param];
            const newValue = newRecord[param];
            const lastValue = last[param];

            if (newValue === undefined || lastValue === undefined) return;
            if (typeof newValue !== 'number' || typeof lastValue !== 'number') return;
            if (isNaN(newValue) || isNaN(lastValue)) return;

            const change = newValue - lastValue;
            const absChange = Math.abs(change);

            analysis.details[param] = {
                current: newValue,
                previous: lastValue,
                change: change
            };

            if (param === 'ammonia' || param === 'nitrite' || param === 'nitrate' || param === 'turbidity') {
                if (change < 0 && absChange >= (threshold.goodChange || threshold.badChange)) {
                    goodChanges.push({ param, change: absChange });
                }
                if (change > 0 && absChange >= threshold.badChange) {
                    badChanges.push({ param, change, threshold: threshold.max });
                }

                if (threshold.danger && newValue >= threshold.danger) {
                    analysis.warnings.push(`${PARAM_NAMES[param]} 危险: ${newValue} (阈值: ${threshold.danger})`);
                } else if (threshold.max && newValue >= threshold.max) {
                    analysis.warnings.push(`${PARAM_NAMES[param]} 偏高: ${newValue} (阈值: ${threshold.max})`);
                }
            }

            if (param === 'dissolvedOxygen') {
                if (change > 0 && absChange >= (threshold.goodChange || threshold.badChange)) {
                    goodChanges.push({ param, change: absChange });
                }
                if (change < 0 && absChange >= threshold.badChange) {
                    badChanges.push({ param, change, threshold: threshold.min });
                }
                if (threshold.min && newValue <= threshold.min) {
                    analysis.warnings.push(`溶解氧偏低: ${newValue} (阈值: ${threshold.min})`);
                }
            }

            if (param === 'temperature' || param === 'ph') {
                if (absChange >= threshold.badChange) {
                    analysis.warnings.push(`${PARAM_NAMES[param]} 骤变: ${lastValue} → ${newValue}`);
                }
                if (threshold.min !== undefined && newValue <= threshold.min) {
                    analysis.warnings.push(`${PARAM_NAMES[param]} 过低: ${newValue}`);
                }
                if (threshold.max !== undefined && newValue >= threshold.max) {
                    analysis.warnings.push(`${PARAM_NAMES[param]} 过高: ${newValue}`);
                }
            }
        });

        let isWaterChangeThisTime = false;
        if (goodChanges.length >= MIN_GOOD_CHANGES_FOR_WATER_CHANGE && badChanges.length === 0) {
            const totalGoodChange = goodChanges.reduce((sum, c) => sum + c.change, 0);
            if (totalGoodChange >= MIN_TOTAL_GOOD_CHANGE) {
                analysis.isWaterChange = true;
                analysis.status = 'water_change';
                analysis.warnings = [];
                isWaterChangeThisTime = true;
                state.waterChangeDetected = true;
                state.waterChangeStartTime = currentTime;
            }
        }

        if (!isWaterChangeThisTime && waterChangeDetectedBefore) {
            const elapsed = currentTime - state.waterChangeStartTime;
            if (elapsed < WATER_CHANGE_RECOVERY_MS) {
                analysis.warnings = [];
                analysis.status = 'water_change_recovery';
            } else {
                state.waterChangeDetected = false;
            }
        }

        if (badChanges.length >= 2) {
            if (!state.waterChangeDetected || isWaterChangeThisTime) {
                analysis.status = 'warning';
            }
        }

        if (analysis.warnings.length > 0) {
            if (!state.waterChangeDetected || isWaterChangeThisTime) {
                analysis.status = 'warning';
            }
        }

        state.lastRecord = { ...newRecord };
        state.lastAnalysis = analysis;

        return analysis;
    }

    function getState() {
        return { ...state };
    }

    function isWaterChangeActive(currentTime = Date.now()) {
        if (!state.waterChangeDetected) return false;
        return (currentTime - state.waterChangeStartTime) < WATER_CHANGE_RECOVERY_MS;
    }

    return {
        analyze,
        reset,
        getState,
        isWaterChangeActive,
        THRESHOLDS
    };
}

function validateWaterQualityData(data) {
    if (!data || typeof data !== 'object') {
        return { valid: false, error: '数据格式无效' };
    }

    const requiredParams = [
        'temperature', 'ph', 'ammonia', 'nitrite', 
        'nitrate', 'dissolvedOxygen', 'turbidity'
    ];

    const missingParams = requiredParams.filter(p => data[p] === undefined);
    if (missingParams.length > 0) {
        return { valid: false, error: `缺少参数: ${missingParams.map(p => PARAM_NAMES[p] || p).join(', ')}` };
    }

    for (const param of requiredParams) {
        const value = data[param];
        if (typeof value !== 'number' || isNaN(value)) {
            return { valid: false, error: `参数 ${PARAM_NAMES[param] || param} 不是有效数字` };
        }

        const threshold = THRESHOLDS[param];
        if (threshold.min !== undefined && value < threshold.min * 0.5) {
            return { valid: false, error: `参数 ${PARAM_NAMES[param] || param} 超出合理范围: ${value}` };
        }
        if (threshold.max !== undefined && value > threshold.max * 2) {
            return { valid: false, error: `参数 ${PARAM_NAMES[param] || param} 超出合理范围: ${value}` };
        }
    }

    return { valid: true, errors: [] };
}

module.exports = {
    createWaterQualityAnalyzer,
    validateWaterQualityData,
    THRESHOLDS,
    WATER_CHANGE_RECOVERY_MS
};
