// Loaded only by the isolated coverage server, which has a private IPC channel.
process.on("message", (message) => {
  if (message === "fomous:coverage") {
    process.send({ coverage: globalThis.__coverage__ ?? {} });
  }
});
