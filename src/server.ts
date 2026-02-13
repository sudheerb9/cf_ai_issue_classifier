import { routeAgentRequest, type Schedule } from "agents";

import { getSchedulePrompt } from "agents/schedule";

import { AIChatAgent } from "@cloudflare/ai-chat";
import {
  generateId,
  streamText,
  type StreamTextOnFinishCallback,
  stepCountIs,
  createUIMessageStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  type ToolSet
} from "ai";
import { openai } from "@ai-sdk/openai";
import { processToolCalls, cleanupMessages } from "./utils";
import { tools, executions } from "./tools";
// import { env } from "cloudflare:workers";

const model = openai("gpt-4o-2024-11-20");
// Cloudflare AI Gateway
// const openai = createOpenAI({
//   apiKey: env.OPENAI_API_KEY,
//   baseURL: env.GATEWAY_BASE_URL,
// });

/**
 * Chat Agent implementation that handles real-time AI chat interactions
 */
export class Chat extends AIChatAgent<Env> {
  /**
   * Ensures Linear MCP connection with retry logic and error handling
   */
  private async ensureLinearMcpConnection(linearMcpUrl: string, retries = 3): Promise<void> {
    const linearServerId = "linear-mcp";

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        // Check if server is already registered
        const existingServers = this.mcp.listServers();
        const isRegistered = existingServers.some(s => s.id === linearServerId);

        if (!isRegistered) {
          // Register the server first
          await this.mcp.registerServer(linearServerId, {
            url: linearMcpUrl,
            name: "Linear MCP",
            callbackUrl: process.env.MCP_CALLBACK_URL || "http://localhost:5174/mcp/callback"
          });
        }

        // Try to connect to the server
        const connectionResult = await this.mcp.connectToServer(linearServerId);

        if (connectionResult.state === "connected") {
          // Discover server capabilities (tools, resources, prompts)
          const discovery = await this.mcp.discoverIfConnected(linearServerId);
          if (discovery?.success) {
            this.logMcpConnectionSuccess();
            return; // Success!
          } else {
            throw new Error(`Discovery failed: ${discovery?.error || "Unknown error"}`);
          }
        } else if (connectionResult.state === "authenticating") {
          console.log("⚠️ Linear MCP requires OAuth authentication:", connectionResult.authUrl);
          return; // OAuth flow needed, don't retry
        } else if (connectionResult.state === "failed") {
          throw new Error(connectionResult.error || "Connection failed");
        } else {
          // Already connected or in progress, check if we can discover
          const discovery = await this.mcp.discoverIfConnected(linearServerId);
          if (discovery?.success) {
            this.logMcpConnectionSuccess();
            return;
          }
          // If discovery fails, try connecting again
          throw new Error("Connection state unclear, retrying...");
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`❌ Linear MCP connection attempt ${attempt}/${retries} failed:`, errorMessage);

        if (attempt < retries) {
          // Exponential backoff: wait 1s, 2s, 4s
          const delay = Math.pow(2, attempt - 1) * 1000;
          console.log(`⏳ Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          console.error("❌ All Linear MCP connection attempts failed. Continuing without Linear integration.");
          // Continue without Linear MCP if all retries fail
        }
      }
    }
  }

  /**
   * Logs successful MCP connection with tool details
   */
  private logMcpConnectionSuccess(): void {
    const mcpTools = this.mcp.getAITools();
    const mcpToolsCount = Object.keys(mcpTools).length;
    const mcpToolNames = Object.keys(mcpTools);

    console.log(`✅ Linear MCP connected successfully. Found ${mcpToolsCount} tools:`, mcpToolNames);

    if (mcpToolsCount > 0) {
      console.log("Available MCP tools:", Object.entries(mcpTools).map(([name, tool]: [string, any]) => ({
        name,
        description: tool.description || "No description"
      })));
    }
  }
  /**
   * Handles incoming chat messages and manages the response stream
   */
  async onChatMessage(
    onFinish: StreamTextOnFinishCallback<ToolSet>,
    options?: { abortSignal?: AbortSignal }
  ) {
    // Optional: Connect to Linear MCP server. Default to Linear's hosted MCP endpoint
    // This is in addition to any other MCP connections that might be configured
    const linearMcpUrl = process.env.LINEAR_MCP_URL || "https://mcp.linear.app/sse";
    if (linearMcpUrl) {
      await this.ensureLinearMcpConnection(linearMcpUrl);
    }

    // const mcpConnection = await this.mcp.connect(
    //   "https://path-to-mcp-server/sse"
    // );

    // Collect all tools, including MCP tools
    const allTools = {
      ...tools,
      ...this.mcp.getAITools()
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Clean up incomplete tool calls to prevent API errors
        const cleanedMessages = cleanupMessages(this.messages);

        // Process any pending tool calls from previous messages
        // This handles human-in-the-loop confirmations for tools
        const processedMessages = await processToolCalls({
          messages: cleanedMessages,
          dataStream: writer,
          tools: allTools,
          executions
        });

        const result = streamText({
          system: `You are a helpful issue triage assistant that helps classify and create issues in Linear.

When a user provides an issue title and description:
1. Automatically use the estimateSeverity, estimateSentiment, and determineTeam tools to analyze the issue
2. Present the analysis results to the user (severity, sentiment, and assigned team)
3. Ask for confirmation before using the createLinearIssue tool
4. Once confirmed, create the issue in Linear and return the issue URL

Available teams: Engineering, Product, Customer Support, Sales

${getSchedulePrompt({ date: new Date() })}

If the user asks to schedule a task, use the schedule tool to schedule the task.
`,

          messages: await convertToModelMessages(processedMessages),
          model,
          tools: allTools,
          // Type boundary: streamText expects specific tool types, but base class uses ToolSet
          // This is safe because our tools satisfy ToolSet interface (verified by 'satisfies' in tools.ts)
          onFinish: onFinish as unknown as StreamTextOnFinishCallback<
            typeof allTools
          >,
          stopWhen: stepCountIs(10),
          abortSignal: options?.abortSignal
        });

        writer.merge(result.toUIMessageStream());
      }
    });

    return createUIMessageStreamResponse({ stream });
  }
  async executeTask(description: string, _task: Schedule<string>) {
    await this.saveMessages([
      ...this.messages,
      {
        id: generateId(),
        role: "user",
        parts: [
          {
            type: "text",
            text: `Running scheduled task: ${description}`
          }
        ],
        metadata: {
          createdAt: new Date()
        }
      }
    ]);
  }
}

/**
 * Worker entry point that routes incoming requests to the appropriate handler
 */
export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/check-open-ai-key") {
      const hasOpenAIKey = !!process.env.OPENAI_API_KEY;
      return Response.json({
        success: hasOpenAIKey
      });
    }

    if (url.pathname === "/check-linear-mcp") {
      const hasLinearMcpUrl = !!process.env.LINEAR_MCP_URL;
      return Response.json({
        success: hasLinearMcpUrl
      });
    }

    if (url.pathname === "/health") {
      return Response.json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        services: {
          openai: !!process.env.OPENAI_API_KEY,
          linearMcp: !!process.env.LINEAR_MCP_URL
        }
      });
    }

    if (!process.env.OPENAI_API_KEY) {
      console.error(
        "OPENAI_API_KEY is not set, don't forget to set it locally in .dev.vars, and use `wrangler secret bulk .dev.vars` to upload it to production"
      );
    }
    return (
      // Route the request to our agent or return 404 if not found
      (await routeAgentRequest(request, env)) ||
      new Response("Not found", { status: 404 })
    );
  }
} satisfies ExportedHandler<Env>;
