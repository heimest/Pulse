import * as grpc from "@grpc/grpc-js";
import type { MonitorStatus } from "../domain/types.js";
import { loadPulsePackage } from "./proto.js";

export interface GrpcCheckRequest {
  monitorId: string;
  url: string;
}

export interface GrpcCheckResult {
  monitorId: string;
  status: MonitorStatus;
  httpStatusCode: number | null;
  responseTimeMs: number | null;
  errorMessage: string | null;
}

interface PulseService {
  new (
    address: string,
    credentials: grpc.ChannelCredentials,
  ): grpc.Client & {
    CheckOnce: (
      request: Record<string, unknown>,
      callback: (
        error: grpc.ServiceError | null,
        response: Record<string, unknown>,
      ) => void,
    ) => void;
    close: () => void;
  };
}

export class CheckerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckerUnavailableError";
  }
}

export interface CheckClientOptions {
  /** Time allowed to reach the Checker process. */
  connectTimeoutMs?: number;
  /** Time allowed for CheckOnce after the channel is ready. */
  readTimeoutMs?: number;
}

const DEFAULT_CONNECT_TIMEOUT_MS = 2_000;
const DEFAULT_READ_TIMEOUT_MS = 3_000;

type CheckOnceCall = (
  request: Record<string, unknown>,
  metadata: grpc.Metadata,
  options: { deadline: Date },
  callback: (
    error: grpc.ServiceError | null,
    response: Record<string, unknown>,
  ) => void,
) => void;

export function createCheckGrpcClient(
  address: string,
  options: CheckClientOptions = {},
) {
  const connectTimeoutMs =
    options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  const readTimeoutMs = options.readTimeoutMs ?? DEFAULT_READ_TIMEOUT_MS;
  const pulseNamespace = loadPulsePackage().pulse as Record<string, unknown>;
  const CheckService = pulseNamespace.CheckService as PulseService;
  const client = new CheckService(address, grpc.credentials.createInsecure());
  const checkOnceCall = client.CheckOnce.bind(
    client,
  ) as unknown as CheckOnceCall;

  return {
    async checkOnce(request: GrpcCheckRequest): Promise<GrpcCheckResult> {
      await waitUntilReady(client, connectTimeoutMs);
      const response = await callCheckOnce(
        checkOnceCall,
        request,
        readTimeoutMs,
      );
      const status = String(response.status ?? "UNKNOWN");
      return {
        monitorId: String(response.monitorId ?? request.monitorId),
        status:
          status === "UP" || status === "DOWN" || status === "UNKNOWN"
            ? status
            : "UNKNOWN",
        httpStatusCode: Number(response.httpStatusCode ?? 0) || null,
        responseTimeMs: Number(response.responseTimeMs ?? 0) || null,
        errorMessage: String(response.errorMessage ?? "") || null,
      };
    },
    close() {
      client.close();
    },
  };
}

function waitUntilReady(client: grpc.Client, timeoutMs: number): Promise<void> {
  const deadline = new Date(Date.now() + timeoutMs);
  return new Promise((resolve, reject) => {
    client.waitForReady(deadline, (error) => {
      if (error) {
        reject(new CheckerUnavailableError("checker service is not reachable"));
        return;
      }
      resolve();
    });
  });
}

function callCheckOnce(
  checkOnce: CheckOnceCall,
  request: GrpcCheckRequest,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const deadline = new Date(Date.now() + timeoutMs);
  return new Promise((resolve, reject) => {
    checkOnce(
      { monitorId: request.monitorId, url: request.url },
      new grpc.Metadata(),
      { deadline },
      (error, response) => {
        if (error) {
          reject(
            new CheckerUnavailableError(
              "checker service failed or exceeded the read timeout",
            ),
          );
          return;
        }
        resolve(response);
      },
    );
  });
}

export type CheckGrpcClient = ReturnType<typeof createCheckGrpcClient>;
