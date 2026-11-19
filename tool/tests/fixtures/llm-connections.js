const unwrap = async (promise) => {
  const result = await promise;
  if (!result.ok) throw Error(result.error);
  return result.value.connection;
};
const panel = new LlmConnectionPanel(document.getElementById("connections"), {
  change: (action, input) => unwrap(window.lab.connections(action, input)),
  check: () => unwrap(window.lab.checkConnection()),
  inspect: async (executable) => {
    const result = await window.lab.codexStatus(executable);
    if (!result.ok) throw Error(result.error);
    return result.value;
  },
});
void unwrap(window.lab.load()).then((connection) => panel.update(connection));
