const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { 
    createFeedingScheduler, 
    validateFeedingParams,
    DEFAULT_COOLDOWN_MS 
} = require('../server/feedingScheduler');

describe('Feeding Scheduler - 指令去重测试', () => {
    let scheduler;

    beforeEach(() => {
        scheduler = createFeedingScheduler({ cooldownMs: 5000 });
        scheduler.reset();
    });

    test('首次投喂应该成功', () => {
        const check = scheduler.canFeed();
        assert.equal(check.canFeed, true);
        
        const result = scheduler.recordFeeding('req-1');
        assert.equal(result.success, true);
    });

    test('冷却期内重复投喂应该被拒绝', () => {
        scheduler.recordFeeding('req-1', 1000);
        
        const check = scheduler.canFeed(null, 2000);
        assert.equal(check.canFeed, false);
        assert.equal(check.reason, 'cooldown');
        assert.equal(check.remaining, 4000);
    });

    test('冷却期后应该允许再次投喂', () => {
        const s = createFeedingScheduler({ cooldownMs: 5000 });
        s.recordFeeding('req-1', 1000);
        s.completeFeeding();
        
        const check = s.canFeed(null, 7000);
        assert.equal(check.canFeed, true);
    });

    test('相同请求ID应该被识别为重复', () => {
        const reqId = 'unique-request-123';
        scheduler.recordFeeding(reqId, 1000);
        
        const check = scheduler.canFeed(reqId, 7000);
        assert.equal(check.canFeed, false);
        assert.equal(check.reason, 'duplicate_request_id');
    });

    test('不同请求ID在冷却期后应该允许', () => {
        const s = createFeedingScheduler({ cooldownMs: 5000 });
        s.recordFeeding('req-1', 1000);
        s.completeFeeding();
        
        const check = s.canFeed('req-2', 7000);
        assert.equal(check.canFeed, true);
    });

    test('generateRequestId 应该生成唯一ID', () => {
        const id1 = scheduler.generateRequestId();
        const id2 = scheduler.generateRequestId();
        
        assert.notEqual(id1, id2);
        assert.match(id1, /^feed-\d+-[a-z0-9]+$/);
    });

    test('getRemainingCooldown 应该返回正确的剩余时间', () => {
        scheduler.recordFeeding('req-1', 1000);
        
        const remaining = scheduler.getRemainingCooldown(3000);
        assert.equal(remaining, 3000);
    });

    test('isInCooldown 应该正确判断状态', () => {
        scheduler.recordFeeding('req-1', 1000);
        
        assert.equal(scheduler.isInCooldown(3000), true);
        assert.equal(scheduler.isInCooldown(7000), false);
    });
});

describe('Feeding Scheduler - 参数验证测试', () => {
    test('正常投喂量应该通过验证', () => {
        const result = validateFeedingParams({ amount: 3 });
        assert.equal(result.valid, true);
        assert.deepEqual(result.errors, []);
    });

    test('缺少参数应该失败', () => {
        const result = validateFeedingParams({});
        assert.equal(result.valid, false);
        assert.ok(result.errors.includes('缺少投喂量参数'));
    });

    test('非数字参数应该失败', () => {
        const result = validateFeedingParams({ amount: 'abc' });
        assert.equal(result.valid, false);
        assert.ok(result.errors.includes('投喂量必须是有效数字'));
    });

    test('投喂量过小应该失败', () => {
        const result = validateFeedingParams({ amount: 0.1 });
        assert.equal(result.valid, false);
        assert.ok(result.errors.includes('投喂量应在 0.5-10g 之间'));
    });

    test('投喂量过大应该失败', () => {
        const result = validateFeedingParams({ amount: 15 });
        assert.equal(result.valid, false);
        assert.ok(result.errors.includes('投喂量应在 0.5-10g 之间'));
    });

    test('边界值应该通过', () => {
        assert.equal(validateFeedingParams({ amount: 0.5 }).valid, true);
        assert.equal(validateFeedingParams({ amount: 10 }).valid, true);
    });
});

describe('Feeding Scheduler - 状态管理测试', () => {
    test('reset 应该重置所有状态', () => {
        const s = createFeedingScheduler({ cooldownMs: 5000 });
        s.recordFeeding('req-1');
        
        s.reset();
        
        const check = s.canFeed();
        assert.equal(check.canFeed, true);
    });

    test('completeFeeding 应该清除投喂中状态', () => {
        const s = createFeedingScheduler({ cooldownMs: 5000 });
        s.recordFeeding('req-1');
        s.completeFeeding();
        
        const state = s.getState();
        assert.equal(state.isFeeding, false);
    });

    test('getState 应该返回当前状态', () => {
        const s = createFeedingScheduler({ cooldownMs: 5000 });
        s.recordFeeding('req-1', 1000);
        
        const state = s.getState();
        assert.ok(Array.isArray(state.pendingRequestIds));
        assert.equal(state.pendingRequestIds.length, 1);
    });
});
