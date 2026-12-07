import { runMonitoredBackgroundTask } from '../core/whatsapp-traffic-guard.js';
/**
 * Starts optional runtime subsystems without putting them on the WhatsApp
 * connection critical path. Each task is isolated so one unavailable service
 * cannot prevent the remaining startup tasks from being attempted.
 */
export function launchBackgroundStartupTasks(tasks, { logger = console } = {}) {
  if (!Array.isArray(tasks)) throw new TypeError('tasks must be an array');

  return tasks.map((task, index) => {
    const name = String(task?.name || `background-task-${index + 1}`).slice(0, 100);
    const run = task?.run;
    const onSuccess = task?.onSuccess;

    const promise = Promise.resolve()
      .then(() => {
        if (typeof run !== 'function') throw new TypeError(`Background task ${name} has no run function`);
        return runMonitoredBackgroundTask(name, run);
      })
      .then(async result => {
        if (typeof onSuccess === 'function') await onSuccess(result);
        logger?.info?.({ task: name }, 'Optional runtime startup task completed');
        return { name, status: 'ready', result };
      })
      .catch(error => {
        const errorName = String(error?.name || 'Error').slice(0, 80);
        const errorCode = error?.code == null ? null : String(error.code).slice(0, 80);
        // Error messages may embed tokens or environment values. Keep logs to
        // stable error class/code metadata; detailed secrets must stay local.
        logger?.warn?.(
          { task: name, errorName, errorCode },
          'Optional runtime startup task failed; WhatsApp core remains available',
        );
        return { name, status: 'failed', errorName, errorCode };
      });

    return Object.freeze({ name, promise });
  });
}
