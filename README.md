# AI Issue Classifier for Linear

A Cloudflare Workers app that uses AI to automatically classify and create issues in Linear. It analyzes issue titles and descriptions to estimate severity, sentiment, and routes them to the right team.

## Overview

When you submit an issue through the chat interface, the AI:
1. Estimates severity (critical, high, medium, low)
2. Estimates customer sentiment (urgent, negative, neutral, positive)
3. Determines which team should handle it (Engineering, Product, Customer Support, Sales)
4. Creates the issue in Linear after you confirm

All the analysis happens automatically - you just provide the title and description.

## Features

- AI-powered classification using GPT-4o
- Real-time streaming responses
- Automatic team routing
- Linear integration via MCP
- Human confirmation before creating issues
- Persistent chat history (Durable Objects)
- Dark/light theme UI
- Health check endpoints

## How it works

The `Chat` class extends `AIChatAgent` which extends `Agent`, which is a Durable Object. So each chat session gets its own Durable Object instance that stores:
- Chat messages (`this.messages`)
- MCP connections (`this.mcp`)
- Scheduled tasks
- All state in an embedded SQLite database

When a request comes in, `routeAgentRequest()` automatically:
- Extracts the agent ID from the URL
- Gets or creates a Durable Object instance for that session
- Routes to `Chat.onChatMessage()`

You don't manually create Durable Object instances - the framework handles it.

## Setup

### Prerequisites

- Node.js 18+
- Cloudflare account
- OpenAI API key
- Linear workspace (optional)

### Installation

1. Clone and install:
```bash
git clone https://github.com/sudheerb9/cf_ai_issue_classifier.git
cd cf_ai_issue_classifier
npm install
```

2. Create `.dev.vars` file:
```env
OPENAI_API_KEY=your_openai_api_key_here
LINEAR_MCP_URL=https://mcp.linear.app/sse
LINEAR_WORKSPACE=your-workspace-name
MCP_CALLBACK_URL=https://your-app.com/mcp/callback
```

3. Start dev server:
```bash
npm start
```

4. Open `http://localhost:5174`

### Deployment

```bash
# Set secrets
wrangler secret put OPENAI_API_KEY
wrangler secret put LINEAR_MCP_URL
wrangler secret put LINEAR_WORKSPACE

# Deploy
npm run deploy
```

## Usage

Just type in the chat:

```
Title: Login page broken
Description: Users can't log in, getting 500 errors
```

The AI will:
1. Run `estimateSeverity`, `estimateSentiment`, and `determineTeam` in parallel
2. Show you the results
3. Ask for confirmation
4. Create the issue in Linear when you confirm

The Linear issue will include the original description plus the AI's analysis.

## Tools

### Auto-executing tools (no confirmation needed)

- **estimateSeverity**: Returns critical/high/medium/low
- **estimateSentiment**: Returns urgent/negative/neutral/positive
- **determineTeam**: Returns Engineering/Product/Customer Support/Sales

### Confirmation-required tools

- **createLinearIssue**: Creates issue in Linear. This tool calls the three estimation tools internally, then uses Linear MCP to create the issue.

## MCP Integration

The app connects to Linear via Model Context Protocol (MCP). 

When `LINEAR_MCP_URL` is set:
1. Registers the MCP server (if not already registered)
2. Connects to it
3. Discovers available tools
4. Makes those tools available to the AI model

If connection fails, it retries 3 times with exponential backoff (1s, 2s, 4s). If all retries fail, it continues without Linear integration.

Important: to use Linear's hosted MCP you must register an OAuth app with Linear and configure its callback URL. The MCP server will return an `authUrl` during the connection flow when OAuth is required — ensure the app's redirect/callback URI matches your `MCP_CALLBACK_URL` (for local development use a public tunnel, or set the callback to your deployed Worker URL). If OAuth is not configured on the MCP side, the connection may fail with an "OAuth configuration incomplete: missing authUrl" error.

## Configuration

### Environment Variables

- `OPENAI_API_KEY` (required): Your OpenAI API key
- `LINEAR_MCP_URL` (optional): Linear MCP server endpoint
- `LINEAR_WORKSPACE` (optional): Your Linear workspace name
- `MCP_CALLBACK_URL` (optional): OAuth callback URL for MCP

### Checking Status

- `/check-open-ai-key` - Check if OpenAI key is configured
- `/check-linear-mcp` - Check if Linear MCP is configured
- `/health` - Overall health check

## Project Structure

```
src/
├── server.ts       # Chat agent (Durable Object)
├── tools.ts        # AI tools
├── utils.ts        # Helper functions
├── app.tsx         # React UI
└── client.tsx      # React entry point
```

## Development

```bash
npm start          # Start dev server
npm run deploy     # Deploy to Cloudflare
npm run check      # Type check and lint
npm run types      # Generate types from wrangler config
```
