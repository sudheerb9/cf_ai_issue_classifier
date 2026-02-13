/**
 * Tool definitions for the AI chat agent
 * Tools can either require human confirmation or execute automatically
 */
import { tool, type ToolSet, generateText } from "ai";
import { z } from "zod/v3";

import type { Chat } from "./server";
import { getCurrentAgent } from "agents";
import { scheduleSchema } from "agents/schedule";
import { openai } from "@ai-sdk/openai";

const model = openai("gpt-4o-2024-11-20");

/**
 * Weather information tool that requires human confirmation
 * When invoked, this will present a confirmation dialog to the user
 */
const getWeatherInformation = tool({
  description: "show the weather in a given city to the user",
  inputSchema: z.object({ city: z.string() })
  // Omitting execute function makes this tool require human confirmation
});

/**
 * Local time tool that executes automatically
 * Since it includes an execute function, it will run without user confirmation
 * This is suitable for low-risk operations that don't need oversight
 */
const getLocalTime = tool({
  description: "get the local time for a specified location",
  inputSchema: z.object({ location: z.string() }),
  execute: async ({ location }) => {
    console.log(`Getting local time for ${location}`);
    return "10am";
  }
});

const scheduleTask = tool({
  description: "A tool to schedule a task to be executed at a later time",
  inputSchema: scheduleSchema,
  execute: async ({ when, description }) => {
    // we can now read the agent context from the ALS store
    const { agent } = getCurrentAgent<Chat>();

    function throwError(msg: string): string {
      throw new Error(msg);
    }
    if (when.type === "no-schedule") {
      return "Not a valid schedule input";
    }
    const input =
      when.type === "scheduled"
        ? when.date // scheduled
        : when.type === "delayed"
          ? when.delayInSeconds // delayed
          : when.type === "cron"
            ? when.cron // cron
            : throwError("not a valid schedule input");
    try {
      agent!.schedule(input!, "executeTask", description);
    } catch (error) {
      console.error("error scheduling task", error);
      return `Error scheduling task: ${error}`;
    }
    return `Task scheduled for type "${when.type}" : ${input}`;
  }
});

/**
 * Tool to list all scheduled tasks
 * This executes automatically without requiring human confirmation
 */
const getScheduledTasks = tool({
  description: "List all tasks that have been scheduled",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();

    try {
      const tasks = agent!.getSchedules();
      if (!tasks || tasks.length === 0) {
        return "No scheduled tasks found.";
      }
      return tasks;
    } catch (error) {
      console.error("Error listing scheduled tasks", error);
      return `Error listing scheduled tasks: ${error}`;
    }
  }
});

/**
 * Tool to cancel a scheduled task by its ID
 * This executes automatically without requiring human confirmation
 */
const cancelScheduledTask = tool({
  description: "Cancel a scheduled task using its ID",
  inputSchema: z.object({
    taskId: z.string().describe("The ID of the task to cancel")
  }),
  execute: async ({ taskId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      await agent!.cancelSchedule(taskId);
      return `Task ${taskId} has been successfully canceled.`;
    } catch (error) {
      console.error("Error canceling scheduled task", error);
      return `Error canceling task ${taskId}: ${error}`;
    }
  }
});

/**
 * Tool to estimate issue severity - auto-executing
 * Analyzes title and description to determine severity level
 */
const estimateSeverity = tool({
  description: "Analyze issue title and description to estimate severity level (critical, high, medium, low)",
  inputSchema: z.object({
    title: z.string().describe("The issue title"),
    description: z.string().describe("The issue description")
  }),
  execute: async ({ title, description }) => {
    try {
      const result = await generateText({
        model,
        prompt: `Analyze the following issue and determine its severity level. Return ONLY one word: critical, high, medium, or low.

Title: ${title}
Description: ${description}

Consider:
- Critical: System down, data loss, security breach, complete service outage
- High: Major feature broken, significant impact on users, urgent fix needed
- Medium: Feature partially broken, moderate impact, can be worked around
- Low: Minor issue, cosmetic problem, nice-to-have improvement

Severity:`
      });

      const severity = result.text.trim().toLowerCase();
      const validSeverities = ["critical", "high", "medium", "low"];
      const finalSeverity = validSeverities.find(s => severity.includes(s)) || "medium";

      return {
        severity: finalSeverity,
        reasoning: `Based on the analysis of "${title}", the severity is estimated as ${finalSeverity}.`
      };
    } catch (error) {
      console.error("Error estimating severity:", error);
      return {
        severity: "medium",
        reasoning: "Unable to analyze severity, defaulting to medium."
      };
    }
  }
});

/**
 * Tool to estimate customer sentiment - auto-executing
 * Analyzes title and description to determine sentiment
 */
const estimateSentiment = tool({
  description: "Analyze customer sentiment from issue title and description (positive, neutral, negative, urgent)",
  inputSchema: z.object({
    title: z.string().describe("The issue title"),
    description: z.string().describe("The issue description")
  }),
  execute: async ({ title, description }) => {
    try {
      const result = await generateText({
        model,
        prompt: `Analyze the sentiment expressed in the following issue. Return ONLY one word: positive, neutral, negative, or urgent.

Title: ${title}
Description: ${description}

Consider:
- Urgent: Expresses immediate need, frustration, or time-sensitive concern
- Negative: Complaints, dissatisfaction, disappointment
- Neutral: Factual reporting, no strong emotion
- Positive: Appreciation, suggestions, constructive feedback

Sentiment:`
      });

      const sentiment = result.text.trim().toLowerCase();
      const validSentiments = ["urgent", "negative", "neutral", "positive"];
      const finalSentiment = validSentiments.find(s => sentiment.includes(s)) || "neutral";

      return {
        sentiment: finalSentiment,
        reasoning: `Based on the analysis of "${title}", the sentiment is estimated as ${finalSentiment}.`
      };
    } catch (error) {
      console.error("Error estimating sentiment:", error);
      return {
        sentiment: "neutral",
        reasoning: "Unable to analyze sentiment, defaulting to neutral."
      };
    }
  }
});

/**
 * Tool to determine team assignment - auto-executing
 * Analyzes title and description to determine which team should handle the issue
 */
const determineTeam = tool({
  description: "Determine which team should handle this issue based on content (Engineering, Product, Customer Support, Sales)",
  inputSchema: z.object({
    title: z.string().describe("The issue title"),
    description: z.string().describe("The issue description")
  }),
  execute: async ({ title, description }) => {
    try {
      const result = await generateText({
        model,
        prompt: `Analyze the following issue and determine which team should handle it. Return ONLY one team name: Engineering, Product, Customer Support, or Sales.

Title: ${title}
Description: ${description}

Consider:
- Engineering: Technical bugs, code issues, infrastructure problems, API errors, performance issues
- Product: Feature requests, UX improvements, product strategy, roadmap questions
- Customer Support: Account issues, billing questions, how-to questions, user assistance
- Sales: Pricing questions, enterprise inquiries, partnership opportunities, sales-related issues

Team:`
      });

      const team = result.text.trim();
      const validTeams = ["Engineering", "Product", "Customer Support", "Sales"];
      const finalTeam = validTeams.find(t => team.toLowerCase().includes(t.toLowerCase())) || "Engineering";

      return {
        team: finalTeam,
        reasoning: `Based on the analysis of "${title}", the issue should be assigned to ${finalTeam}.`
      };
    } catch (error) {
      console.error("Error determining team:", error);
      return {
        team: "Engineering",
        reasoning: "Unable to determine team, defaulting to Engineering."
      };
    }
  }
});

/**
 * Tool to create issue in Linear - requires confirmation
 * This tool calls the three estimation tools internally and then creates the Linear issue
 */
const createLinearIssue = tool({
  description: "Create a Linear issue with estimated severity, sentiment, and team assignment. This will first analyze the issue, then create it in Linear.",
  inputSchema: z.object({
    title: z.string().describe("The issue title"),
    description: z.string().describe("The issue description")
  })
  // No execute function = requires confirmation
});

/**
 * Export all available tools
 * These will be provided to the AI model to describe available capabilities
 */
export const tools = {
  getWeatherInformation,
  getLocalTime,
  scheduleTask,
  getScheduledTasks,
  cancelScheduledTask,
  estimateSeverity,
  estimateSentiment,
  determineTeam,
  createLinearIssue
} satisfies ToolSet;

/**
 * Implementation of confirmation-required tools
 * This object contains the actual logic for tools that need human approval
 * Each function here corresponds to a tool above that doesn't have an execute function
 */
export const executions = {
  getWeatherInformation: async ({ city }: { city: string }) => {
    console.log(`Getting weather information for ${city}`);
    return `The weather in ${city} is sunny`;
  },
  createLinearIssue: async ({ title, description }: { title: string; description: string }, context?: any) => {
    try {
      // Call the three estimation tools in parallel
      // Note: execute functions return the result directly (not wrapped)
      const severityPromise = estimateSeverity.execute?.({ title, description }, context);
      const sentimentPromise = estimateSentiment.execute?.({ title, description }, context);
      const teamPromise = determineTeam.execute?.({ title, description }, context);

      if (!severityPromise || !sentimentPromise || !teamPromise) {
        throw new Error("Estimation tools are not available");
      }

      const [severityResult, sentimentResult, teamResult] = await Promise.all([
        severityPromise,
        sentimentPromise,
        teamPromise
      ]);

      // Type guard to ensure results are objects, not async iterables
      const getSeverity = (result: any): { severity: string; reasoning: string } => {
        if (typeof result === 'object' && result !== null && 'severity' in result) {
          return result;
        }
        return { severity: "medium", reasoning: "Unable to determine severity" };
      };

      const getSentiment = (result: any): { sentiment: string; reasoning: string } => {
        if (typeof result === 'object' && result !== null && 'sentiment' in result) {
          return result;
        }
        return { sentiment: "neutral", reasoning: "Unable to determine sentiment" };
      };

      const getTeam = (result: any): { team: string; reasoning: string } => {
        if (typeof result === 'object' && result !== null && 'team' in result) {
          return result;
        }
        return { team: "Engineering", reasoning: "Unable to determine team" };
      };

      const severity = getSeverity(severityResult);
      const sentiment = getSentiment(sentimentResult);
      const team = getTeam(teamResult);

      // Get the agent to access MCP tools
      const { agent } = getCurrentAgent<Chat>();

      if (!agent) {
        throw new Error("Agent context not available");
      }

      // Get Linear MCP tools
      const mcpTools = agent.mcp.getAITools();

      // Find the Linear issue creation tool (typically named something like "create_issue" or "linear_create_issue")
      // We'll try common names
      const linearCreateTool = mcpTools["create_issue"] ||
        mcpTools["linear_create_issue"] ||
        mcpTools["issues_create"] ||
        Object.values(mcpTools).find((tool: any) =>
          tool?.description?.toLowerCase().includes("create") &&
          tool?.description?.toLowerCase().includes("issue")
        ) as any;

      if (!linearCreateTool || typeof linearCreateTool.execute !== 'function') {
        throw new Error("Linear MCP create issue tool not found. Please ensure Linear MCP is connected.");
      }

      // Prepare the issue description with analysis
      const enrichedDescription = `${description}

---
**Analysis:**
- **Severity:** ${severity.severity} (${severity.reasoning})
- **Sentiment:** ${sentiment.sentiment} (${sentiment.reasoning})
- **Team:** ${team.team} (${team.reasoning})`;

      // Create issue in Linear using MCP tool
      // The exact parameters depend on Linear MCP tool schema
      const linearIssue = await linearCreateTool.execute({
        title,
        description: enrichedDescription,
        team: team.team,
        priority: severity.severity === "critical" ? "urgent" :
          severity.severity === "high" ? "high" :
            severity.severity === "medium" ? "medium" : "low"
      }, context);

      // Extract issue URL from Linear response
      // Linear typically returns an issue object with url or identifier
      const issueUrl = (linearIssue as any)?.url ||
        (linearIssue as any)?.identifier ||
        `https://linear.app/${process.env.LINEAR_WORKSPACE || "workspace"}/issue/${(linearIssue as any)?.id || (linearIssue as any)?.identifier}`;

      return {
        success: true,
        issueId: (linearIssue as any)?.id || (linearIssue as any)?.identifier,
        issueUrl,
        severity: severity.severity,
        sentiment: sentiment.sentiment,
        team: team.team,
        message: `Issue created successfully in Linear!\n\n**Analysis Results:**\n- Severity: ${severity.severity}\n- Sentiment: ${sentiment.sentiment}\n- Team: ${team.team}\n\n**Linear Issue:** ${issueUrl}`
      };
    } catch (error) {
      console.error("Error creating Linear issue:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        message: `Failed to create Linear issue: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }
};
