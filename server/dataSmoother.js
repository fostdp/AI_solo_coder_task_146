const DEFAULT_SMOOTHING_FACTOR = 0.03;
const DEFAULT_MAX_SPEED = 0.1;

function createDataSmoother(initialValue = 0, options = {}) {
    const smoothingFactor = options.smoothingFactor || DEFAULT_SMOOTHING_FACTOR;
    const maxSpeed = options.maxSpeed || DEFAULT_MAX_SPEED;
    const minValue = options.minValue !== undefined ? options.minValue : null;
    const maxValue = options.maxValue !== undefined ? options.maxValue : null;
    
    let state = {
        currentValue: initialValue,
        targetValue: initialValue,
        lastUpdateTime: Date.now()
    };

    function reset(value = initialValue) {
        state = {
            currentValue: value,
            targetValue: value,
            lastUpdateTime: Date.now()
        };
    }

    function setTarget(target) {
        let clampedTarget = target;
        if (minValue !== null && clampedTarget < minValue) {
            clampedTarget = minValue;
        }
        if (maxValue !== null && clampedTarget > maxValue) {
            clampedTarget = maxValue;
        }
        state.targetValue = clampedTarget;
        return state.targetValue;
    }

    function step(deltaTime = null) {
        const dt = deltaTime !== null ? deltaTime : 1;
        const diff = state.targetValue - state.currentValue;
        
        let change = diff * smoothingFactor;
        
        const maxChange = Math.abs(diff) * maxSpeed;
        if (Math.abs(change) > maxChange) {
            change = maxChange * Math.sign(diff);
        }
        
        if (dt !== 1) {
            change *= Math.min(dt / 16, 2);
        }
        
        let newValue = state.currentValue + change;
        
        if (minValue !== null && newValue < minValue) {
            newValue = minValue;
        }
        if (maxValue !== null && newValue > maxValue) {
            newValue = maxValue;
        }
        
        state.currentValue = newValue;
        state.lastUpdateTime = Date.now();
        
        return state.currentValue;
    }

    function getCurrent() {
        return state.currentValue;
    }

    function getTarget() {
        return state.targetValue;
    }

    function hasReachedTarget(tolerance = 0.001) {
        return Math.abs(state.currentValue - state.targetValue) < tolerance;
    }

    function getProgress() {
        const totalDiff = Math.abs(state.targetValue - (state.currentValue - (state.targetValue - state.currentValue)));
        if (totalDiff === 0) return 1;
        const currentProgress = Math.abs(state.currentValue - (state.currentValue - (state.targetValue - state.currentValue)));
        return Math.min(1, Math.abs(state.currentValue - (state.currentValue - (state.targetValue - state.currentValue))) / totalDiff);
    }

    function getState() {
        return { ...state };
    }

    return {
        setTarget,
        step,
        getCurrent,
        getTarget,
        hasReachedTarget,
        getProgress,
        reset,
        getState,
        smoothingFactor
    };
}

function createMultiSmoother(initialValues = {}, options = {}) {
    const smoothers = {};
    
    Object.keys(initialValues).forEach(key => {
        smoothers[key] = createDataSmoother(initialValues[key], options[key] || {});
    });

    function setTargets(targets) {
        Object.keys(targets).forEach(key => {
            if (smoothers[key]) {
                smoothers[key].setTarget(targets[key]);
            }
        });
    }

    function stepAll(deltaTime = null) {
        const results = {};
        Object.keys(smoothers).forEach(key => {
            results[key] = smoothers[key].step(deltaTime);
        });
        return results;
    }

    function getAllCurrent() {
        const results = {};
        Object.keys(smoothers).forEach(key => {
            results[key] = smoothers[key].getCurrent();
        });
        return results;
    }

    function getAllTargets() {
        const results = {};
        Object.keys(smoothers).forEach(key => {
            results[key] = smoothers[key].getTarget();
        });
        return results;
    }

    function allReachedTarget(tolerance = 0.001) {
        return Object.values(smoothers).every(s => s.hasReachedTarget(tolerance));
    }

    function getSmoother(key) {
        return smoothers[key];
    }

    return {
        setTargets,
        stepAll,
        getAllCurrent,
        getAllTargets,
        allReachedTarget,
        getSmoother
    };
}

function linearInterpolation(start, end, t) {
    const clampedT = Math.max(0, Math.min(1, t));
    return start + (end - start) * clampedT;
}

function smoothStepInterpolation(start, end, t) {
    const clampedT = Math.max(0, Math.min(1, t));
    const smoothT = clampedT * clampedT * (3 - 2 * clampedT);
    return start + (end - start) * smoothT;
}

module.exports = {
    createDataSmoother,
    createMultiSmoother,
    linearInterpolation,
    smoothStepInterpolation,
    DEFAULT_SMOOTHING_FACTOR,
    DEFAULT_MAX_SPEED
};
