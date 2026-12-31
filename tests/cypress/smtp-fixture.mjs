import { once } from "node:events";
import { createServer } from "node:net";
import { createInterface } from "node:readline";

export async function startSmtpFixture() {
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.on("close", () => sockets.delete(socket));
    socket.setTimeout(5000, () => socket.destroy());
    const lines = createInterface({ input: socket, crlfDelay: Infinity });
    const send = (reply) => socket.write(`${reply}\r\n`);
    let acceptingContent = false;
    let acceptedRecipient = false;
    let containsSubject = false;
    send("220 fomous.test SMTP fixture");

    lines.on("line", (line) => {
      if (acceptingContent) {
        if (line === ".") {
          acceptingContent = false;
          send(containsSubject ? "250 Message accepted" : "554 Message must have a subject");
        } else if (/^Subject: .+/i.test(line)) {
          containsSubject = true;
        }
        return;
      }

      const verb = line.split(/[ :]/, 1)[0].toUpperCase();
      switch (verb) {
        case "EHLO":
        case "HELO":
          send("250 fomous.test");
          break;
        case "MAIL":
          acceptedRecipient = false;
          containsSubject = false;
          send("250 Sender accepted");
          break;
        case "RCPT":
          if (/^RCPT TO:<(?!(?:visitor)-)[a-z0-9-]+@example\.test>$/i.test(line)) {
            acceptedRecipient = true;
            send("250 Recipient accepted");
          } else {
            send("550 Recipient rejected by fixture");
          }
          break;
        case "DATA":
          acceptingContent = acceptedRecipient;
          send(acceptedRecipient ? "354 End the message with a single dot" : "503 Recipient required");
          break;
        case "QUIT":
          socket.end("221 Closing connection\r\n");
          break;
        default:
          send("502 Command unsupported by fixture");
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    port: server.address().port,
    close: () => {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
