import { spawn } from "node:child_process";
import {
  access,
  mkdtemp,
  writeFile,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fingerprint } from "./profiles.mjs";
import { validateConnection } from "./catalog.mjs";

export function codexEnvironment(environment = process.env) {
  const env = { ...environment };
  // This mode must never silently consume separately billed API credentials.
  for (const key of [
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "OPENAI_BASE_URL",
    "CODEX_THREAD_ID",
    "CODEX_SESSION_ID",
    "CODEX_INTERNAL_ORIGINATOR_OVERRIDE",
  ])
    delete env[key];
  return env;
}
export async function resolveCodex(
  executable = "codex",
  environment = process.env,
) {
  if (executable !== "codex") {
    if (!path.isAbsolute(executable))
      throw Error("Codex 실행 파일은 절대 경로로 지정해 주세요.");
    await access(executable, constants.X_OK);
    return executable;
  }
  const candidates = (environment.PATH ?? "")
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) =>
      path.join(dir, process.platform === "win32" ? "codex.exe" : "codex"),
    );
  candidates.push(
    path.join(homedir(), ".local/bin/codex"),
    path.join(homedir(), ".codex/packages/standalone/current/bin/codex"),
  );
  for (const file of candidates) {
    try {
      await access(file, constants.X_OK);
      return file;
    } catch {}
  }
  throw Error(
    "설치된 Codex CLI를 찾지 못했습니다. Codex를 설치하거나 실행 파일 경로를 지정해 주세요.",
  );
}

// No shell interpolation, bounded output, and cancellation waits for process exit before cleanup.
export function runCodexProcess(
  executable,
  args,
  { cwd, input = "", signal, timeoutMs = 15000, env = codexEnvironment() } = {},
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Error("Codex 작업이 취소되었습니다."));
      return;
    }
    const child = spawn(executable, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "",
      stderr = "",
      failure,
      killTimer;
    const kill = (signalName) => {
      try {
        if (process.platform !== "win32" && child.pid)
          process.kill(-child.pid, signalName);
        else child.kill(signalName);
      } catch {}
    };
    const stop = (message) => {
      if (failure) return;
      failure = Error(message);
      kill("SIGTERM");
      killTimer = setTimeout(() => kill("SIGKILL"), 1000);
    };
    const abort = () => stop("Codex 작업이 취소되었습니다.");
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(
      () => stop("Codex 응답 시간 제한에 도달했습니다."),
      timeoutMs,
    );
    child.stdout.on("data", (chunk) => {
      if (failure) return;
      stdout += chunk.toString();
      if (Buffer.byteLength(stdout) > 2_000_000)
        stop("Codex 응답 크기 한도 초과");
    });
    child.stderr.on("data", (chunk) => {
      if (failure) return;
      stderr += chunk.toString();
      if (Buffer.byteLength(stderr) > 1_000_000)
        stop("Codex 실행 로그 크기 한도 초과");
    });
    child.stdin.on("error", () => {});
    child.on("error", () => {
      failure = Error(
        "Codex CLI를 실행하지 못했습니다. 설치와 실행 파일 경로를 확인해 주세요.",
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      signal?.removeEventListener("abort", abort);
      if (failure) reject(failure);
      else resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

export class CodexClient {
  constructor({
    runProcess = runCodexProcess,
    resolveExecutable = resolveCodex,
    environment = process.env,
  } = {}) {
    this.runProcess = runProcess;
    this.resolveExecutable = resolveExecutable;
    this.environment = environment;
  }
  async status(executable = "codex", { signal } = {}) {
    try {
      const file = await this.resolveExecutable(executable, this.environment),
        env = codexEnvironment(this.environment);
      const version = await this.runProcess(file, ["--version"], {
        signal,
        env,
      });
      if (version.code !== 0 || !/^codex-cli\s+[\d.]+/m.test(version.stdout))
        throw Error("Codex CLI 실행 파일이 아닙니다.");
      const help = await this.runProcess(file, ["exec", "--help"], {
        signal,
        env,
      });
      if (
        ![
          "--ignore-user-config",
          "--output-schema",
          "--ephemeral",
          "--image",
        ].every((flag) => help.stdout.includes(flag))
      )
        throw Error(
          "설치된 Codex CLI를 업데이트해 주세요. 이미지·구조화 출력·독립 실행 옵션이 필요합니다.",
        );
      const login = await this.runProcess(
        file,
        ["-c", 'forced_login_method="chatgpt"', "login", "status"],
        { signal, env },
      );
      const loggedIn =
        login.code === 0 &&
        /Logged in using ChatGPT/i.test(login.stdout + login.stderr);
      return {
        available: true,
        executable: file,
        version: version.stdout.trim().slice(0, 100),
        loggedIn,
        message: loggedIn
          ? "Codex 설치와 ChatGPT 로그인을 확인했습니다. 모델은 호출하지 않았습니다."
          : "터미널에서 codex login으로 ChatGPT 로그인 후 다시 확인해 주세요. 이 모드는 API 키 로그인을 사용하지 않습니다.",
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { available: false, loggedIn: false, message: error.message };
    }
  }
  async execute({
    connection,
    instructions,
    input,
    schema,
    image,
    signal,
    taskId = randomUUID(),
  }) {
    if (connection.provider !== "codex-cli")
      throw Error("Codex 연결 설정이 아닙니다.");
    validateConnection(connection);
    const status = await this.status(connection.executable, { signal });
    if (!status.available || !status.loggedIn)
      throw Object.assign(Error(status.message), { retryable: false });
    const prompt = JSON.stringify(input);
    if (Buffer.byteLength(prompt) + (image?.length ?? 0) > 6_000_000)
      throw Error("Codex 입력 자료 한도 초과");
    const directory = await mkdtemp(path.join(tmpdir(), "llm-codex-"));
    try {
      const schemaFile = path.join(directory, "schema.json"),
        resultFile = path.join(directory, "result.json"),
        instructionFile = path.join(directory, "instructions.md");
      await writeFile(schemaFile, JSON.stringify(schema), { mode: 0o600 });
      await writeFile(
        instructionFile,
        "You are an analysis-only assistant. Use only supplied JSON and the attached image. Return the requested JSON. Do not run tools, edit files, or access external resources.\n\n" +
          instructions,
        { mode: 0o600 },
      );
      const args = [
        "exec",
        "--ignore-user-config",
        "--ephemeral",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "--json",
        "--cd",
        directory,
        "--output-schema",
        schemaFile,
        "--output-last-message",
        resultFile,
        "--model",
        connection.model,
        "-c",
        'forced_login_method="chatgpt"',
        "-c",
        'model_provider="openai"',
        "-c",
        'approval_policy="never"',
        "-c",
        "features.shell_tool=false",
        "-c",
        "features.multi_agent=false",
        "-c",
        "features.plugins=false",
        "-c",
        'web_search="disabled"',
        "-c",
        "project_doc_max_bytes=0",
        "-c",
        "mcp_servers={}",
        "-c",
        "model_instructions_file=" + JSON.stringify(instructionFile),
      ];
      if (connection.effort && connection.effort !== "default")
        args.push(
          "-c",
          "model_reasoning_effort=" + JSON.stringify(connection.effort),
        );
      if (image) {
        const imageFile = path.join(directory, "board.png");
        await writeFile(imageFile, image, { mode: 0o600 });
        args.push("--image", imageFile);
      }
      args.push("-");
      const response = await this.runProcess(status.executable, args, {
        cwd: directory,
        input: prompt,
        signal,
        timeoutMs: connection.timeoutMs ?? 300000,
        env: codexEnvironment(this.environment),
      });
      if (response.code !== 0) {
        const quota =
          /usage limit|rate limit|quota|credit|too many requests/i.test(
            response.stderr + response.stdout,
          );
        throw Object.assign(
          Error(
            quota
              ? "Codex 계정의 사용 한도에 도달했습니다. Codex 사용량과 재개 가능 시간을 확인해 주세요."
              : "Codex 분석 실행에 실패했습니다. 터미널의 codex login 상태, 모델 접근 권한과 네트워크 연결을 확인해 주세요.",
          ),
          { retryable: false },
        );
      }
      const events = response.stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return {};
          }
        });
      if (
        !events.some((event) => event.type === "turn.completed") ||
        events.some((event) => event.type === "turn.failed")
      )
        throw Error("Codex 분석이 완료되지 않았습니다.");
      if ((await stat(resultFile)).size > 2_000_000)
        throw Error("Codex 응답 크기 한도 초과");
      const raw = await readFile(resultFile, "utf8");
      let output;
      try {
        output = JSON.parse(raw);
      } catch {
        throw Error("Codex 응답이 요구한 JSON 형식이 아닙니다.");
      }
      return {
        taskId,
        output,
        audit: {
          taskId,
          provider: "codex-cli",
          cliVersion: status.version,
          providerRequestId:
            events.find((event) => event.type === "thread.started")
              ?.thread_id ?? null,
          actualModel: connection.model,
          modelSource: "requested",
          effort: connection.effort ?? "default",
          usage:
            events.find((event) => event.type === "turn.completed")?.usage ??
            null,
          requestHash: fingerprint({
            instructions,
            input,
            schema,
            model: connection.model,
            effort: connection.effort,
            imageHash: image ? fingerprint(image.toString("base64")) : null,
          }),
          responseHash: fingerprint(output),
          createdAt: new Date().toISOString(),
        },
      };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
