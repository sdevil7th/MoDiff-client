import assert from 'node:assert/strict';

// Tie the submitted graph to a single fresh Expert task and its terminal output.
export function checkNativeResourceSession(
  { request, ack, events, raw },
  { originalTaskId, type, displayType, expectedMediaCount = 1 },
) {
  const { task, outputs } = raw;
  assert.notEqual(task.task_id, originalTaskId);
  assert.equal(task.status, 'completed');
  assert.equal(task.attempt_index, 0);
  assert.equal(task.resourceCandidateId, null);
  assert.equal(task.runtimePreparation.resourceMode, 'expert');
  assert.equal(task.runtimePreparation.residentRecipeReusable, false);
  assert.equal(task.runtimePreparation.incomingModelFamily, type);
  assert.equal(ack.error, false);
  assert.equal(ack.task_id, task.task_id);
  assert.equal(ack.sid, task.sid);
  assert.equal(task.sid, request.sid);
  assert.equal(task.client_run_id, request.runtimeHints.clientRunId);
  assert.equal(task.workflow_tab_id, request.runtimeHints.workflowTabId);
  assert.equal(task.run_input_hash, request.runtimeHints.runInputHash);
  assert.deepEqual(task.workflow_snapshot, request.runtimeHints.workflowSnapshot);
  assert.ok(events.every((e) => e.task_id === task.task_id));
  const completed = events.filter((e) => e.type === 'graph_completed');
  assert.equal(completed.length, 1);
  const [end] = completed;
  for (const k of [
    'sid',
    'client_run_id',
    'workflow_tab_id',
    'run_input_hash',
    'runtimeFingerprint',
    'runtimeMeasurement',
    'runtimePreparation',
  ])
    assert.deepEqual(end[k], task[k]);
  assert.deepEqual(end.runtimeHints.workflowSnapshot, task.workflow_snapshot);
  assert.deepEqual(end.resourceRetryHistory, []);
  assert.equal(outputs.length, 1);
  const [output] = outputs;
  assert.equal(output.taskId, task.task_id);
  assert.equal(output.backendProvenance.backendExecutionId, task.task_id);
  assert.equal(output.nodeId, task.current_node);
  assert.equal(output.sid, task.sid);
  assert.equal(output.clientRunId, task.client_run_id);
  assert.equal(output.workflowTabId, task.workflow_tab_id);
  assert.equal(output.runInputHash, task.run_input_hash);
  assert.equal(output.displayType, displayType);
  assert.equal(output.modelType, type);
  assert.equal(output.attemptIndex, 0);
  assert.ok(Number.isSafeInteger(expectedMediaCount) && expectedMediaCount > 0);
  assert.equal(output.mediaItems.length, expectedMediaCount);
  return { task, output };
}
