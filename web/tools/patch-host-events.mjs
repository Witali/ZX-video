// Add timestamped host input to the SAME instruction-boundary dispatch used
// by hardware devices. Keep a separate growing queue: a stalled UI can deliver
// more edges than the fixed-size device timer ring can safely hold.
export function patchHostEvents(source) {
  const begin=source.indexOf('function ZX_Clock()');
  const end=source.indexOf('function TaskQueue(',begin);
  if(begin<0||end<begin)throw Error('Host input clock anchor changed');
  let clock=source.slice(begin,end);
  function once(before,after){
    if(clock.split(before).length!==2)throw Error(`Host input anchor changed: ${before.slice(0,70)}`);
    clock=clock.replace(before,after);
  }
  once('var _slicing = false, _sliceMachineOrigin = 0;', `var _slicing = false, _sliceMachineOrigin = 0;
    var _hostEvents = [], _hostHead = 0;

    function nextHostEvent() {
        while (_hostHead < _hostEvents.length && _hostEvents[_hostHead].cancelled) _hostHead++;
        if (_hostHead === _hostEvents.length) {
            _hostEvents.length = 0; _hostHead = 0;
        } else if (_hostHead > 256 && _hostHead * 2 > _hostEvents.length) {
            _hostEvents = _hostEvents.slice(_hostHead); _hostHead = 0;
        }
        return _hostEvents[_hostHead];
    }
    function dispatchHostEvents(time) {
        var event;
        // All equal-time edges run before the next CPU instruction, allowing
        // independent simultaneous keys rather than a last-direction policy.
        while ((event = nextHostEvent()) && event.tsEvent <= time) {
            _hostHead++;
            event.invoke();
        }
    }
    function hostDeadline(timestamp) {
        return _baseTstates + Math.max(0, timestamp - _baseTimestamp) * _tstatesPerMs;
    }
    function clearHostEvents() {
        for (var i = _hostHead; i < _hostEvents.length; i++) _hostEvents[i].cancelled = true;
        _hostEvents.length = 0; _hostHead = 0;
    }
    function retimeHostEvents() {
        // Frequency changes explicitly rebase the host epoch. Never leave
        // an old-speed input deadline in the new timeline or rewind the CPU.
        var time = currentTstates();
        for (var i = _hostHead; i < _hostEvents.length; i++) {
            var event = _hostEvents[i], requested = hostDeadline(event.hostTimestamp);
            event.tsEvent = Math.max(time, requested);
            event.lateTstates = Math.max(0, time - requested);
        }
    }`);
  once(`_taskQueue.process(_tstates);
        var next = _taskQueue.nextTask;`, `_taskQueue.process(_tstates);
        dispatchHostEvents(_tstates);
        var next = _taskQueue.nextTask, input = nextHostEvent();`);
  once('return next ? next.tsEvent - _sliceMachineOrigin : Infinity;',
    'return Math.min(next ? next.tsEvent : Infinity, input ? input.tsEvent : Infinity) - _sliceMachineOrigin;');
  const stepped='\t\t\t_taskQueue.process(_tstates);';
  if(clock.split(stepped).length!==3)throw Error('Host input stepped dispatch changed');
  clock=clock.replaceAll(stepped,stepped+'\n            dispatchHostEvents(_tstates);');
  once('clearInterval(_intervalId);','clearInterval(_intervalId);\n        clearHostEvents();');
  // Only updateTstatesPerMs(), not ordinary run()/resume(), owns this rebase.
  const rebase=/_baseTstates = currentTstates\(\);\r?\n[ \t]*_baseTimestamp = hostNow\(\);/g;
  if([...clock.matchAll(rebase)].length!==1)throw Error('Host input frequency rebase changed');
  clock=clock.replace(rebase,match=>match+'\n            retimeHostEvents();');
  once('\tthis.run = run;', `    // Timestamp is performance.now()-relative and already normalized by the
    // input adapter. Late events cannot rewrite executed history: apply them
    // at the next available instruction boundary, without stretching a pulse.
    this.queue_host_event = function (func, timestamp) {
        if (!_running) { func(); return null; }
        var now = hostNow();
        timestamp = Number.isFinite(timestamp) ? Math.min(now, timestamp) : now;
        var time = currentTstates(), requested = hostDeadline(timestamp);
        var event = { hostTimestamp: timestamp, tsEvent: Math.max(time, requested),
            lateTstates: Math.max(0, time - requested), invoke: func, cancelled: false };
        // Stable upper-bound insertion preserves delivery order for ties.
        var lo = _hostHead, hi = _hostEvents.length;
        while (lo < hi) {
            var mid = (lo + hi) >>> 1;
            if (_hostEvents[mid].tsEvent <= event.tsEvent) lo = mid + 1; else hi = mid;
        }
        _hostEvents.splice(lo, 0, event);
        if (_slicing) _cpu.reschedule_event(event.tsEvent - _sliceMachineOrigin);
        return event;
    };
\tthis.run = run;`);
  return source.slice(0,begin)+clock+source.slice(end);
}
