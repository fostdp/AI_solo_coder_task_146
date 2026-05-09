const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { 
    createWaterQualityAnalyzer, 
    validateWaterQualityData,
    THRESHOLDS,
    WATER_CHANGE_RECOVERY_MS
} = require('../server/waterQualityAnalyzer');

describe('Water Quality Analyzer - 换水识别测试', () => {
    let analyzer;

    beforeEach(() => {
        analyzer = createWaterQualityAnalyzer();
        analyzer.reset();
    });

    const createNormalWaterData = (overrides = {}) => ({
        temperature: 26.5,
        ph: 7.2,
        ammonia: 0.15,
        nitrite: 0.02,
        nitrate: 25,
        dissolvedOxygen: 7.5,
        turbidity: 2.3,
        ...overrides
    });

    test('首次数据不会触发分析', () => {
        const data = createNormalWaterData();
        const analysis = analyzer.analyze(data);
        
        assert.equal(analysis.status, 'normal');
        assert.equal(analysis.isWaterChange, false);
        assert.equal(analysis.warnings.length, 0);
    });

    test('多指标同时向好方向跳变应该识别为换水', () => {
        const badData = createNormalWaterData({
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60,
            turbidity: 8,
            dissolvedOxygen: 5
        });
        analyzer.analyze(badData, 1000);

        const waterChangeData = createNormalWaterData({
            ammonia: 0.1,
            nitrite: 0.01,
            nitrate: 20,
            turbidity: 2,
            dissolvedOxygen: 8
        });
        const analysis = analyzer.analyze(waterChangeData, 2000);

        assert.equal(analysis.isWaterChange, true);
        assert.equal(analysis.status, 'water_change');
        assert.equal(analysis.warnings.length, 0);
    });

    test('换水后恢复期应该抑制告警', () => {
        const badData = createNormalWaterData({
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60,
            turbidity: 8,
            dissolvedOxygen: 5
        });
        analyzer.analyze(badData, 1000);

        const waterChangeData = createNormalWaterData({
            ammonia: 0.1,
            nitrite: 0.01,
            nitrate: 20,
            turbidity: 2,
            dissolvedOxygen: 8
        });
        analyzer.analyze(waterChangeData, 2000);

        const badDuringRecovery = createNormalWaterData({
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            turbidity: 3,
            dissolvedOxygen: 7.5
        });
        const analysis = analyzer.analyze(badDuringRecovery, 3000);

        assert.equal(analysis.status, 'water_change_recovery');
        assert.equal(analysis.warnings.length, 0);
    });

    test('换水恢复期过后应该恢复正常告警', () => {
        const badData = createNormalWaterData({
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60,
            turbidity: 8,
            dissolvedOxygen: 5
        });
        analyzer.analyze(badData, 1000);

        const waterChangeData = createNormalWaterData({
            ammonia: 0.1,
            nitrite: 0.01,
            nitrate: 20,
            turbidity: 2,
            dissolvedOxygen: 8
        });
        analyzer.analyze(waterChangeData, 2000);

        const afterRecovery = createNormalWaterData({
            ammonia: 0.8,
            nitrite: 0.01,
            nitrate: 25,
            turbidity: 3,
            dissolvedOxygen: 7.5
        });
        const analysis = analyzer.analyze(afterRecovery, 2000 + WATER_CHANGE_RECOVERY_MS + 1000);

        assert.equal(analysis.isWaterChange, false);
        assert.equal(analysis.status, 'warning');
        assert.ok(analysis.warnings.length > 0);
    });

    test('单个指标变化不应该识别为换水', () => {
        const normalData = createNormalWaterData();
        analyzer.analyze(normalData, 1000);

        const singleChange = createNormalWaterData({
            ammonia: 0.05
        });
        const analysis = analyzer.analyze(singleChange, 2000);

        assert.equal(analysis.isWaterChange, false);
    });

    test('向坏方向跳变不应该识别为换水', () => {
        const normalData = createNormalWaterData();
        analyzer.analyze(normalData, 1000);

        const badChange = createNormalWaterData({
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60
        });
        const analysis = analyzer.analyze(badChange, 2000);

        assert.equal(analysis.isWaterChange, false);
        assert.equal(analysis.status, 'warning');
    });

    test('isWaterChangeActive 应该正确判断状态', () => {
        assert.equal(analyzer.isWaterChangeActive(1000), false);

        const badData = createNormalWaterData({
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60,
            turbidity: 8,
            dissolvedOxygen: 5
        });
        analyzer.analyze(badData, 1000);

        const waterChangeData = createNormalWaterData({
            ammonia: 0.1,
            nitrite: 0.01,
            nitrate: 20,
            turbidity: 2,
            dissolvedOxygen: 8
        });
        analyzer.analyze(waterChangeData, 2000);

        assert.equal(analyzer.isWaterChangeActive(3000), true);
        assert.equal(analyzer.isWaterChangeActive(2000 + WATER_CHANGE_RECOVERY_MS + 1000), false);
    });
});

describe('Water Quality Analyzer - 异常数据丢弃测试', () => {
    test('有效水质数据应该通过验证', () => {
        const validData = {
            temperature: 26.5,
            ph: 7.2,
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };

        const result = validateWaterQualityData(validData);
        assert.equal(result.valid, true);
    });

    test('缺少参数应该被拒绝', () => {
        const invalidData = {
            temperature: 26.5,
            ph: 7.2
        };

        const result = validateWaterQualityData(invalidData);
        assert.equal(result.valid, false);
        assert.ok(result.error.includes('缺少参数'));
    });

    test('null数据应该被拒绝', () => {
        const result = validateWaterQualityData(null);
        assert.equal(result.valid, false);
    });

    test('undefined数据应该被拒绝', () => {
        const result = validateWaterQualityData(undefined);
        assert.equal(result.valid, false);
    });

    test('非对象数据应该被拒绝', () => {
        const result = validateWaterQualityData('invalid');
        assert.equal(result.valid, false);
    });

    test('非数字参数应该被拒绝', () => {
        const invalidData = {
            temperature: '26.5',
            ph: 7.2,
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };

        const result = validateWaterQualityData(invalidData);
        assert.equal(result.valid, false);
        assert.ok(result.error.includes('温度'));
    });

    test('NaN参数应该被拒绝', () => {
        const invalidData = {
            temperature: 26.5,
            ph: NaN,
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };

        const result = validateWaterQualityData(invalidData);
        assert.equal(result.valid, false);
        assert.ok(result.error.includes('pH') || result.error.includes('ph'));
    });

    test('超出合理范围的低值应该被拒绝', () => {
        const invalidData = {
            temperature: 5,
            ph: 7.2,
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };

        const result = validateWaterQualityData(invalidData);
        assert.equal(result.valid, false);
        assert.ok(result.error.includes('超出合理范围'));
    });

    test('超出合理范围的高值应该被拒绝', () => {
        const invalidData = {
            temperature: 26.5,
            ph: 7.2,
            ammonia: 2.5,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };

        const result = validateWaterQualityData(invalidData);
        assert.equal(result.valid, false);
        assert.ok(result.error.includes('超出合理范围'));
    });
});

describe('Water Quality Analyzer - 水质告警测试', () => {
    let analyzer;

    beforeEach(() => {
        analyzer = createWaterQualityAnalyzer();
        analyzer.reset();
    });

    const createNormalWaterData = (overrides = {}) => ({
        temperature: 26.5,
        ph: 7.2,
        ammonia: 0.15,
        nitrite: 0.02,
        nitrate: 25,
        dissolvedOxygen: 7.5,
        turbidity: 2.3,
        ...overrides
    });

    test('氨氮过高应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const badData = createNormalWaterData({ ammonia: 0.6 });
        const analysis = analyzer.analyze(badData, 2000);

        assert.equal(analysis.status, 'warning');
        assert.ok(analysis.warnings.some(w => w.includes('氨氮')));
    });

    test('氨氮危险值应该触发危险告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const dangerData = createNormalWaterData({ ammonia: 1.2 });
        const analysis = analyzer.analyze(dangerData, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('危险')));
    });

    test('溶解氧过低应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const lowOxygen = createNormalWaterData({ dissolvedOxygen: 4 });
        const analysis = analyzer.analyze(lowOxygen, 2000);

        assert.equal(analysis.status, 'warning');
        assert.ok(analysis.warnings.some(w => w.includes('溶解氧')));
    });

    test('温度骤变应该触发告警', () => {
        analyzer.analyze(createNormalWaterData({ temperature: 26 }), 1000);
        
        const suddenChange = createNormalWaterData({ temperature: 29 });
        const analysis = analyzer.analyze(suddenChange, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('骤变')));
    });

    test('温度过高应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const hot = createNormalWaterData({ temperature: 35 });
        const analysis = analyzer.analyze(hot, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('过高')));
    });

    test('温度过低应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const cold = createNormalWaterData({ temperature: 15 });
        const analysis = analyzer.analyze(cold, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('过低')));
    });

    test('pH过高应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const highPH = createNormalWaterData({ ph: 9.5 });
        const analysis = analyzer.analyze(highPH, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('过高')));
    });

    test('pH过低应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const lowPH = createNormalWaterData({ ph: 5.5 });
        const analysis = analyzer.analyze(lowPH, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('过低')));
    });

    test('硝酸盐过高应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const highNitrate = createNormalWaterData({ nitrate: 45 });
        const analysis = analyzer.analyze(highNitrate, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('硝酸盐')));
    });

    test('亚硝酸盐过高应该触发告警', () => {
        analyzer.analyze(createNormalWaterData(), 1000);
        
        const highNitrite = createNormalWaterData({ nitrite: 0.25 });
        const analysis = analyzer.analyze(highNitrite, 2000);

        assert.ok(analysis.warnings.some(w => w.includes('亚硝酸盐')));
    });
});

describe('Water Quality Analyzer - 状态管理测试', () => {
    test('reset 应该清除所有状态', () => {
        const analyzer = createWaterQualityAnalyzer();
        
        const badData = {
            temperature: 26.5,
            ph: 7.2,
            ammonia: 0.5,
            nitrite: 0.3,
            nitrate: 60,
            turbidity: 8,
            dissolvedOxygen: 5
        };
        analyzer.analyze(badData, 1000);

        const goodData = {
            temperature: 26.5,
            ph: 7.2,
            ammonia: 0.1,
            nitrite: 0.01,
            nitrate: 20,
            turbidity: 2,
            dissolvedOxygen: 8
        };
        analyzer.analyze(goodData, 2000);

        assert.equal(analyzer.isWaterChangeActive(3000), true);
        
        analyzer.reset();
        
        assert.equal(analyzer.isWaterChangeActive(3000), false);
    });

    test('getState 应该返回当前状态', () => {
        const analyzer = createWaterQualityAnalyzer();
        const normalData = {
            temperature: 26.5,
            ph: 7.2,
            ammonia: 0.15,
            nitrite: 0.02,
            nitrate: 25,
            dissolvedOxygen: 7.5,
            turbidity: 2.3
        };
        analyzer.analyze(normalData, 1000);
        
        const state = analyzer.getState();
        assert.ok(state.lastRecord);
        assert.equal(state.lastRecord.temperature, 26.5);
    });
});
