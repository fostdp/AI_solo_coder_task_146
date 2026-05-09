const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { 
    createDataSmoother,
    createMultiSmoother,
    linearInterpolation,
    smoothStepInterpolation,
    DEFAULT_SMOOTHING_FACTOR,
    DEFAULT_MAX_SPEED
} = require('../server/dataSmoother');

describe('Data Smoother - 数据刷新同步测试', () => {
    test('初始值应该被正确设置', () => {
        const smoother = createDataSmoother(50);
        assert.equal(smoother.getCurrent(), 50);
        assert.equal(smoother.getTarget(), 50);
    });

    test('setTarget 应该设置目标值', () => {
        const smoother = createDataSmoother(50);
        smoother.setTarget(100);
        assert.equal(smoother.getTarget(), 100);
    });

    test('step 应该向目标值平滑过渡', () => {
        const smoother = createDataSmoother(0, { smoothingFactor: 0.1 });
        smoother.setTarget(100);

        const values = [];
        for (let i = 0; i < 100; i++) {
            values.push(smoother.step());
        }

        assert.ok(values[0] > 0);
        assert.ok(values[values.length - 1] > 99);
        assert.ok(Math.abs(values[values.length - 1] - 100) < 0.01);
    });

    test('should not overshoot target value', () => {
        const smoother = createDataSmoother(0, { smoothingFactor: 0.5 });
        smoother.setTarget(100);

        for (let i = 0; i < 100; i++) {
            const val = smoother.step();
            assert.ok(val <= 100.001);
        }
    });

    test('hasReachedTarget 应该正确判断是否到达目标', () => {
        const smoother = createDataSmoother(50, { smoothingFactor: 0.1 });
        
        assert.equal(smoother.hasReachedTarget(), true);
        
        smoother.setTarget(100);
        assert.equal(smoother.hasReachedTarget(), false);
        
        for (let i = 0; i < 200; i++) {
            smoother.step();
        }
        
        assert.equal(smoother.hasReachedTarget(), true);
    });

    test('minValue 和 maxValue 应该限制值的范围', () => {
        const smoother = createDataSmoother(50, { minValue: 0, maxValue: 100 });
        
        smoother.setTarget(200);
        for (let i = 0; i < 200; i++) {
            const val = smoother.step();
            assert.ok(val <= 100);
        }
        
        smoother.setTarget(-50);
        for (let i = 0; i < 200; i++) {
            const val = smoother.step();
            assert.ok(val >= 0);
        }
    });

    test('reset 应该重置到初始值', () => {
        const smoother = createDataSmoother(50, { smoothingFactor: 0.1 });
        smoother.setTarget(100);
        for (let i = 0; i < 50; i++) smoother.step();
        
        smoother.reset(50);
        assert.equal(smoother.getCurrent(), 50);
        assert.equal(smoother.getTarget(), 50);
    });

    test('应该支持自定义初始值', () => {
        const smoother = createDataSmoother(75);
        assert.equal(smoother.getCurrent(), 75);
    });
});

describe('Data Smoother - 多值同步测试', () => {
    test('createMultiSmoother 应该为每个值创建独立的smoother', () => {
        const multi = createMultiSmoother({
            activity: 50,
            temperature: 25,
            ph: 7
        });

        const current = multi.getAllCurrent();
        assert.equal(current.activity, 50);
        assert.equal(current.temperature, 25);
        assert.equal(current.ph, 7);
    });

    test('setTargets 应该更新多个目标值', () => {
        const multi = createMultiSmoother({
            activity: 50,
            temperature: 25
        });

        multi.setTargets({
            activity: 80,
            temperature: 28
        });

        const targets = multi.getAllTargets();
        assert.equal(targets.activity, 80);
        assert.equal(targets.temperature, 28);
    });

    test('stepAll 应该同时平滑多个值', () => {
        const multi = createMultiSmoother(
            { activity: 0, temperature: 0 },
            { 
                activity: { smoothingFactor: 0.1 },
                temperature: { smoothingFactor: 0.1 }
            }
        );

        multi.setTargets({ activity: 100, temperature: 50 });

        for (let i = 0; i < 100; i++) {
            multi.stepAll();
        }

        const current = multi.getAllCurrent();
        assert.ok(current.activity > 99);
        assert.ok(current.temperature > 49);
    });

    test('allReachedTarget 应该判断所有值是否到达目标', () => {
        const multi = createMultiSmoother(
            { activity: 50, temperature: 25 },
            { 
                activity: { smoothingFactor: 0.5, maxSpeed: 1 },
                temperature: { smoothingFactor: 0.5, maxSpeed: 1 }
            }
        );

        assert.equal(multi.allReachedTarget(), true);

        multi.setTargets({ activity: 100, temperature: 30 });
        assert.equal(multi.allReachedTarget(), false);

        for (let i = 0; i < 500; i++) {
            multi.stepAll();
        }

        assert.ok(multi.allReachedTarget(0.1));
    });

    test('getSmoother 应该返回指定key的smoother', () => {
        const multi = createMultiSmoother({ activity: 50 });
        const activitySmoother = multi.getSmoother('activity');
        
        assert.ok(activitySmoother);
        assert.equal(activitySmoother.getCurrent(), 50);
    });
});

describe('Data Smoother - 插值函数测试', () => {
    test('linearInterpolation 应该正确线性插值', () => {
        assert.equal(linearInterpolation(0, 100, 0), 0);
        assert.equal(linearInterpolation(0, 100, 0.5), 50);
        assert.equal(linearInterpolation(0, 100, 1), 100);
    });

    test('linearInterpolation 应该限制t在0-1之间', () => {
        assert.equal(linearInterpolation(0, 100, -0.5), 0);
        assert.equal(linearInterpolation(0, 100, 1.5), 100);
    });

    test('smoothStepInterpolation 应该正确平滑插值', () => {
        assert.equal(smoothStepInterpolation(0, 100, 0), 0);
        assert.equal(smoothStepInterpolation(0, 100, 1), 100);
        
        const mid = smoothStepInterpolation(0, 100, 0.5);
        assert.equal(mid, 50);
    });

    test('smoothStepInterpolation 中间速度应该比线性插值快', () => {
        const linear = linearInterpolation(0, 100, 0.75);
        const smooth = smoothStepInterpolation(0, 100, 0.75);
        
        assert.ok(smooth > linear);
    });
});

describe('Data Smoother - 动画同步场景测试', () => {
    test('活动量从50%到100%应该平滑过渡', () => {
        const smoother = createDataSmoother(50, { 
            smoothingFactor: 0.1,
            maxSpeed: 1,
            minValue: 0,
            maxValue: 100
        });

        smoother.setTarget(100);

        const frameRates = [];
        for (let i = 0; i < 100; i++) {
            const before = smoother.getCurrent();
            smoother.step();
            const after = smoother.getCurrent();
            frameRates.push(after - before);
        }

        const maxChange = Math.max(...frameRates);
        assert.ok(maxChange <= 5, `最大单帧变化量: ${maxChange}, 应该小于等于5`);
        
        assert.ok(Math.abs(smoother.getCurrent() - 100) < 0.1);
    });

    test('活动量下降也应该平滑过渡', () => {
        const smoother = createDataSmoother(100, { 
            smoothingFactor: 0.1,
            minValue: 0,
            maxValue: 100
        });

        smoother.setTarget(30);

        for (let i = 0; i < 200; i++) {
            smoother.step();
        }

        assert.ok(smoother.getCurrent() <= 30.1);
    });

    test('多个传感器数据应该同步平滑', () => {
        const multi = createMultiSmoother(
            { 
                activityLevel: 50,
                waterMovement: 40,
                fishCount: 8
            },
            {
                activityLevel: { smoothingFactor: 0.1, minValue: 0, maxValue: 100 },
                waterMovement: { smoothingFactor: 0.1, minValue: 0, maxValue: 100 },
                fishCount: { smoothingFactor: 0.5, minValue: 0 }
            }
        );

        multi.setTargets({
            activityLevel: 85,
            waterMovement: 70,
            fishCount: 10
        });

        for (let i = 0; i < 200; i++) {
            multi.stepAll();
        }

        const current = multi.getAllCurrent();
        assert.ok(Math.abs(current.activityLevel - 85) < 0.1);
        assert.ok(Math.abs(current.waterMovement - 70) < 0.1);
        assert.equal(Math.round(current.fishCount), 10);
    });

    test('目标值变化时应该从当前位置继续过渡', () => {
        const smoother = createDataSmoother(0, { smoothingFactor: 0.05 });
        
        smoother.setTarget(50);
        for (let i = 0; i < 20; i++) smoother.step();
        
        const midValue = smoother.getCurrent();
        assert.ok(midValue > 0 && midValue < 50);
        
        smoother.setTarget(100);
        const newStart = smoother.getCurrent();
        assert.equal(newStart, midValue);
    });
});

describe('Data Smoother - 配置测试', () => {
    test('DEFAULT_SMOOTHING_FACTOR 应该有默认值', () => {
        assert.ok(DEFAULT_SMOOTHING_FACTOR > 0);
        assert.ok(DEFAULT_SMOOTHING_FACTOR < 1);
    });

    test('DEFAULT_MAX_SPEED 应该有默认值', () => {
        assert.ok(DEFAULT_MAX_SPEED > 0);
        assert.ok(DEFAULT_MAX_SPEED <= 1);
    });

    test('自定义smoothingFactor应该生效', () => {
        const fastSmoother = createDataSmoother(0, { smoothingFactor: 0.5 });
        const slowSmoother = createDataSmoother(0, { smoothingFactor: 0.01 });
        
        fastSmoother.setTarget(100);
        slowSmoother.setTarget(100);
        
        for (let i = 0; i < 10; i++) {
            fastSmoother.step();
            slowSmoother.step();
        }
        
        assert.ok(fastSmoother.getCurrent() > slowSmoother.getCurrent());
    });

    test('getState 应该返回内部状态', () => {
        const smoother = createDataSmoother(50);
        smoother.setTarget(100);
        
        const state = smoother.getState();
        assert.equal(state.currentValue, 50);
        assert.equal(state.targetValue, 100);
    });
});
