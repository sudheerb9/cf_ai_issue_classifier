# This page lists all the prompts I have used in Cursor 

Hello, I have just setup the starter kit of cloudflare agents. Could you please explain me the components of this repository and may be high level overview of how things work ? 

As per my understanding here, we use app.tsx and client.tsx to display the frontend of the chat window. and when a user types in and sends a message - from the react frontend we call methods exposed from useAgentChat of cloudflare/ai-chat modules. I am assuming through this we get a trigger hook onto server.ts onChatMessage. We use the utils and clean up messages, use tools from tools file and any other mcp tools we specify here, we find out if we need to use any tool execute them and stream the result back. 
I am a little confused through the code but I think i will get a hang of it by getting my hands dirty on this,  But i want to know if my understanding is correct ? When we initialized the starter kit - This is deployed on to cloudflare pages and Cloudflare worker execute the api / server part of this repo. Now where does Durable Objects fit in ? Am I missing anything here ? 

This makes much sense now. If I want to build an app that can take title and description of an issue in the chat window and I want to use this information to estimate the severity and sentiment of the issue using the ai model and also determine the team to which the issue belongs (we can pre-define the teams here - Engineering, Product, Customer Support, Sales) and create an issue in linear using Linears mcp server to the respective linear board with provided title, description and estimated severity and sentiment. If I want to do this, I am assuming we dont need to change any of the frontend, add few tools in tools.ts - which contains prompts to estimate severity and sentiment, and the team to which it belongs. integrate linear's mcp, and a tool to create issue with estimated and provided details. Basically, The onChatMessage processes tool which is create issue by estimating stuff - which in turn calls tools to estimate each item in parallel. Only server.ts and tools.ts are to modified. Is my understanding correct ? 

Lets do this step by step .
1. Integrate with Linear mcp. 
2. A tool which estimates serverity - this must be auto exeecuting
3. A tool which estimates customer sentiment - this must be auto executing
4. A tool which determines the team - this must be auto executing 
5. A tool which creates issue in linear - this requires confirmation. - let this call the other 3 tools and return the linear issue created
6. Lets alter frontend to provide a link to linear issue which was created. 

How do I know if linear mcp is registered or not

hey lets not remove any existing stuff related to mcp. Let the chat bot work as earler too

this.mcp.connect is depcreaed we should change it to registerServer may be ?

shoudnt the linear mcp url always be https://mcp.linear.app/sse ? 

yeah lets default it to hosted one 

❌ Linear MCP connection attempt 1/3 failed: OAuth configuration incomplete: missing authUrl

Can you add this to readme ? that we have to register an app in linear. 

How do I create an app in linear ? 