const DEFAULT_COOLDOWN_MS = 5000;
const REQUEST_ID_EXPIRE_MS = 10000;

function createFeedingScheduler(options = {}) {
    const cooldownMs = options.cooldownMs || DEFAULT_COOLDOWN_MS;
    
    let state = {
        lastFeedingTime: 0,
        pendingRequestIds: new Map(),
        isFeeding: false,
        feedingQueue: []
    };

    function reset() {
        state = {
            lastFeedingTime: 0,
            pendingRequestIds: new Map(),
            isFeeding: false,
            feedingQueue: []
        };
    }

    function canFeed(requestId = null, currentTime = Date.now()) {
        const timeSinceLastFeed = currentTime - state.lastFeedingTime;
        const inCooldown = timeSinceLastFeed < cooldownMs;
        
        if (inCooldown) {
            return {
                canFeed: false,
                reason: 'cooldown',
                remaining: cooldownMs - timeSinceLastFeed,
                cooldownMs
            };
        }

        if (requestId && state.pendingRequestIds.has(requestId)) {
            return {
                canFeed: false,
                reason: 'duplicate_request_id',
                requestId,
                cooldownMs
            };
        }

        if (state.isFeeding) {
            return {
                canFeed: false,
                reason: 'feeding_in_progress',
                cooldownMs
            };
        }

        return {
            canFeed: true,
            cooldownMs
        };
    }

    function recordFeeding(requestId = null, currentTime = Date.now()) {
        state.lastFeedingTime = currentTime;
        state.isFeeding = true;
        
        if (requestId) {
            state.pendingRequestIds.set(requestId, currentTime);
            
            setTimeout(() => {
                if (state.pendingRequestIds.has(requestId)) {
                    state.pendingRequestIds.delete(requestId);
                }
            }, REQUEST_ID_EXPIRE_MS);
        }

        return {
            success: true,
            timestamp: currentTime,
            cooldownEndTime: currentTime + cooldownMs
        };
    }

    function completeFeeding() {
        state.isFeeding = false;
    }

    function getRemainingCooldown(currentTime = Date.now()) {
        const elapsed = currentTime - state.lastFeedingTime;
        if (elapsed >= cooldownMs) return 0;
        return cooldownMs - elapsed;
    }

    function isInCooldown(currentTime = Date.now()) {
        return (currentTime - state.lastFeedingTime) < cooldownMs;
    }

    function generateRequestId(prefix = 'feed') {
        return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }

    function getState() {
        return {
            ...state,
            pendingRequestIds: Array.from(state.pendingRequestIds.keys()),
            remainingCooldown: getRemainingCooldown()
        };
    }

    return {
        canFeed,
        recordFeeding,
        completeFeeding,
        getRemainingCooldown,
        isInCooldown,
        generateRequestId,
        reset,
        getState,
        cooldownMs
    };
}

function validateFeedingParams(params) {
    const errors = [];
    
    if (params.amount === undefined) {
        errors.push('缺少投喂量参数');
    } else {
        if (typeof params.amount !== 'number' || isNaN(params.amount)) {
            errors.push('投喂量必须是有效数字');
        } else if (params.amount < 0.5 || params.amount > 10) {
            errors.push('投喂量应在 0.5-10g 之间');
        }
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

module.exports = {
    createFeedingScheduler,
    validateFeedingParams,
    DEFAULT_COOLDOWN_MS,
    REQUEST_ID_EXPIRE_MS
};
