import { afterEach, expect, test } from "vitest";
import * as grpc from "@grpc/grpc-js";
import {
  CheckerUnavailableError,
  createCheckGrpcClient,
} from "../src/grpc/check-client.js";
import { loadPulsePackage } from "../src/grpc/proto.js";

interface TestServer {
  address: string;
  stop(): Promise<void>;
}

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop()));
});

test("checkOnce maps the checker response and does not invent a status", async () => {
  const server = await startServer((_call, callback) => {
    callback(null, {
      monitorId: "m1",
      status: "UP",
      httpStatusCode: 200,
      responseTimeMs: 12,
      errorMessage: "",
    });
  });
  const client = createCheckGrpcClient(server.address, {
    connectTimeoutMs: 1_000,
    readTimeoutMs: 1_000,
  });

  await expect(
    client.checkOnce({ monitorId: "m1", url: "https://example.com" }),
  ).resolves.toEqual({
    monitorId: "m1",
    status: "UP",
    httpStatusCode: 200,
    responseTimeMs: 12,
    errorMessage: null,
  });
  client.close();
});

test("checkOnce fails when the checker exceeds the read timeout", async () => {
  const server = await startServer(() => {
    // Leave the call open until the client deadline fires.
  });
  const client = createCheckGrpcClient(server.address, {
    connectTimeoutMs: 1_000,
    readTimeoutMs: 200,
  });

  await expect(
    client.checkOnce({ monitorId: "m1", url: "https://example.com" }),
  ).rejects.toBeInstanceOf(CheckerUnavailableError);
  client.close();
});

test("checkOnce fails when the checker cannot be reached", async () => {
  const client = createCheckGrpcClient("127.0.0.1:1", {
    connectTimeoutMs: 300,
    readTimeoutMs: 300,
  });

  await expect(
    client.checkOnce({ monitorId: "m1", url: "https://example.com" }),
  ).rejects.toBeInstanceOf(CheckerUnavailableError);
  client.close();
});

function startServer(
  checkOnce: (
    call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
    callback: grpc.sendUnaryData<Record<string, unknown>>,
  ) => void,
): Promise<TestServer> {
  const pulseNamespace = loadPulsePackage().pulse as {
    CheckService: { service: grpc.ServiceDefinition };
  };
  const server = new grpc.Server();
  server.addService(pulseNamespace.CheckService.service, {
    CheckOnce: checkOnce,
  });

  return new Promise((resolve, reject) => {
    server.bindAsync(
      "127.0.0.1:0",
      grpc.ServerCredentials.createInsecure(),
      (error, port) => {
        if (error) {
          reject(error);
          return;
        }
        const running = {
          address: `127.0.0.1:${port}`,
          stop: () =>
            new Promise<void>((done) => {
              server.tryShutdown(() => done());
            }),
        };
        servers.push(running);
        resolve(running);
      },
    );
  });
}
