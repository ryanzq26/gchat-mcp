#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { google } from "googleapis";
import { OAuth2Client } from "google-auth-library";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Google Chat API scopes - full access for comprehensive functionality
const SCOPES = [
  // Space management
  "https://www.googleapis.com/auth/chat.spaces",
  "https://www.googleapis.com/auth/chat.spaces.create",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  // Message management
  "https://www.googleapis.com/auth/chat.messages",
  "https://www.googleapis.com/auth/chat.messages.create",
  "https://www.googleapis.com/auth/chat.messages.readonly",
  // Membership management
  "https://www.googleapis.com/auth/chat.memberships",
  "https://www.googleapis.com/auth/chat.memberships.readonly",
  // Reactions
  "https://www.googleapis.com/auth/chat.messages.reactions",
  "https://www.googleapis.com/auth/chat.messages.reactions.create",
  "https://www.googleapis.com/auth/chat.messages.reactions.readonly",
];

const TOKEN_PATH = path.join(__dirname, "..", "token.json");
const CREDENTIALS_PATH = path.join(__dirname, "..", "credentials.json");

class GoogleChatMCPServer {
  private server: Server;
  private auth: OAuth2Client | null = null;
  private chat: any = null;

  constructor() {
    this.server = new Server(
      {
        name: "gchat-mcp-server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();

    // Error handling
    this.server.onerror = (error) => console.error("[MCP Error]", error);
    process.on("SIGINT", async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  private async initializeAuth(): Promise<void> {
    if (this.auth) return;

    try {
      const credentials = JSON.parse(await fs.readFile(CREDENTIALS_PATH, "utf-8"));
      const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

      this.auth = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

      try {
        const token = JSON.parse(await fs.readFile(TOKEN_PATH, "utf-8"));
        this.auth.setCredentials(token);
      } catch (error) {
        throw new Error(
          "Token file not found. Please run the authentication flow first. " +
          "See README.md for instructions."
        );
      }

      this.chat = google.chat({ version: "v1", auth: this.auth });
    } catch (error) {
      throw new Error(
        `Failed to initialize Google Chat API: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const tools: Tool[] = [
        {
          name: "list_spaces",
          description: "List all Google Chat spaces the user has access to",
          inputSchema: {
            type: "object",
            properties: {
              pageSize: {
                type: "number",
                description: "Maximum number of spaces to return (default: 100)",
              },
              filter: {
                type: "string",
                description: "Filter spaces by type: 'spaceType = \"SPACE\"' or 'spaceType = \"DM\"'",
              },
            },
          },
        },
        {
          name: "get_space",
          description: "Get details about a specific Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
            },
            required: ["spaceName"],
          },
        },
        {
          name: "list_messages",
          description: "List messages in a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              pageSize: {
                type: "number",
                description: "Maximum number of messages to return (default: 50)",
              },
            },
            required: ["spaceName"],
          },
        },
        {
          name: "get_message",
          description: "Get a specific message from Google Chat",
          inputSchema: {
            type: "object",
            properties: {
              messageName: {
                type: "string",
                description: "The resource name of the message (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID')",
              },
            },
            required: ["messageName"],
          },
        },
        {
          name: "send_message",
          description: "Send a message to a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              text: {
                type: "string",
                description: "The text content of the message",
              },
              threadKey: {
                type: "string",
                description: "Optional: A custom thread key to create or reply to a thread",
              },
            },
            required: ["spaceName", "text"],
          },
        },
        {
          name: "reply_to_message",
          description: "Reply to a specific message in Google Chat",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              messageId: {
                type: "string",
                description: "The ID of the message to reply to",
              },
              text: {
                type: "string",
                description: "The text content of the reply",
              },
            },
            required: ["spaceName", "messageId", "text"],
          },
        },
        {
          name: "update_message",
          description: "Update an existing message in Google Chat",
          inputSchema: {
            type: "object",
            properties: {
              messageName: {
                type: "string",
                description: "The resource name of the message (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID')",
              },
              text: {
                type: "string",
                description: "The new text content of the message",
              },
            },
            required: ["messageName", "text"],
          },
        },
        {
          name: "delete_message",
          description: "Delete a message from Google Chat",
          inputSchema: {
            type: "object",
            properties: {
              messageName: {
                type: "string",
                description: "The resource name of the message (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID')",
              },
            },
            required: ["messageName"],
          },
        },
        {
          name: "list_members",
          description: "List members of a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              pageSize: {
                type: "number",
                description: "Maximum number of members to return (default: 100)",
              },
            },
            required: ["spaceName"],
          },
        },
        // Advanced Space Management
        {
          name: "create_space",
          description: "Create a new Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              displayName: {
                type: "string",
                description: "The display name of the space",
              },
              spaceType: {
                type: "string",
                description: "Type of space: 'SPACE' (group chat), 'GROUP_CHAT', or 'DM' (direct message)",
                enum: ["SPACE", "GROUP_CHAT", "DM"],
              },
              externalUserAllowed: {
                type: "boolean",
                description: "Whether external users can be added to the space",
              },
              spaceThreadingState: {
                type: "string",
                description: "Threading state: 'THREADED_MESSAGES', 'GROUPED_MESSAGES', or 'UNTHREADED_MESSAGES'",
                enum: ["THREADED_MESSAGES", "GROUPED_MESSAGES", "UNTHREADED_MESSAGES"],
              },
            },
            required: ["displayName"],
          },
        },
        {
          name: "update_space",
          description: "Update an existing Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              displayName: {
                type: "string",
                description: "New display name for the space",
              },
              spaceDetails: {
                type: "string",
                description: "Description or details about the space",
              },
            },
            required: ["spaceName"],
          },
        },
        {
          name: "delete_space",
          description: "Delete a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
            },
            required: ["spaceName"],
          },
        },
        {
          name: "setup_space",
          description: "Create a space and add users in one operation",
          inputSchema: {
            type: "object",
            properties: {
              displayName: {
                type: "string",
                description: "The display name of the space",
              },
              memberEmails: {
                type: "array",
                items: { type: "string" },
                description: "Array of user email addresses to add as members",
              },
            },
            required: ["displayName", "memberEmails"],
          },
        },
        {
          name: "find_direct_message",
          description: "Find an existing direct message space with a user",
          inputSchema: {
            type: "object",
            properties: {
              userName: {
                type: "string",
                description: "Resource name of the user (e.g., 'users/USER_ID')",
              },
            },
            required: ["userName"],
          },
        },
        {
          name: "complete_import_space",
          description: "Complete the import process for a space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
            },
            required: ["spaceName"],
          },
        },
        // Member Management
        {
          name: "create_member",
          description: "Add a user or group to a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              memberName: {
                type: "string",
                description: "Resource name of the user (e.g., 'users/USER_ID') or group",
              },
              role: {
                type: "string",
                description: "Member role: 'ROLE_MEMBER' or 'ROLE_MANAGER'",
                enum: ["ROLE_MEMBER", "ROLE_MANAGER"],
              },
            },
            required: ["spaceName", "memberName"],
          },
        },
        {
          name: "get_member",
          description: "Get details about a specific space member",
          inputSchema: {
            type: "object",
            properties: {
              memberName: {
                type: "string",
                description: "The resource name of the membership (e.g., 'spaces/SPACE_ID/members/MEMBER_ID')",
              },
            },
            required: ["memberName"],
          },
        },
        {
          name: "update_member",
          description: "Update a member's role in a space",
          inputSchema: {
            type: "object",
            properties: {
              memberName: {
                type: "string",
                description: "The resource name of the membership (e.g., 'spaces/SPACE_ID/members/MEMBER_ID')",
              },
              role: {
                type: "string",
                description: "New member role: 'ROLE_MEMBER' or 'ROLE_MANAGER'",
                enum: ["ROLE_MEMBER", "ROLE_MANAGER"],
              },
            },
            required: ["memberName", "role"],
          },
        },
        {
          name: "delete_member",
          description: "Remove a member from a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              memberName: {
                type: "string",
                description: "The resource name of the membership (e.g., 'spaces/SPACE_ID/members/MEMBER_ID')",
              },
            },
            required: ["memberName"],
          },
        },
        // Reactions
        {
          name: "create_reaction",
          description: "Add an emoji reaction to a message",
          inputSchema: {
            type: "object",
            properties: {
              messageName: {
                type: "string",
                description: "The resource name of the message (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID')",
              },
              emoji: {
                type: "string",
                description: "The emoji unicode or shortcode (e.g., '👍' or ':thumbsup:')",
              },
            },
            required: ["messageName", "emoji"],
          },
        },
        {
          name: "list_reactions",
          description: "List all reactions on a message",
          inputSchema: {
            type: "object",
            properties: {
              messageName: {
                type: "string",
                description: "The resource name of the message (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID')",
              },
              pageSize: {
                type: "number",
                description: "Maximum number of reactions to return (default: 100)",
              },
            },
            required: ["messageName"],
          },
        },
        {
          name: "delete_reaction",
          description: "Remove a reaction from a message",
          inputSchema: {
            type: "object",
            properties: {
              reactionName: {
                type: "string",
                description: "The resource name of the reaction (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID/reactions/REACTION_ID')",
              },
            },
            required: ["reactionName"],
          },
        },
        // Attachments
        {
          name: "get_attachment",
          description: "Get details about a message attachment",
          inputSchema: {
            type: "object",
            properties: {
              attachmentName: {
                type: "string",
                description: "The resource name of the attachment (e.g., 'spaces/SPACE_ID/messages/MESSAGE_ID/attachments/ATTACHMENT_ID')",
              },
            },
            required: ["attachmentName"],
          },
        },
        // Space Events
        {
          name: "get_space_event",
          description: "Get details about a specific space event",
          inputSchema: {
            type: "object",
            properties: {
              eventName: {
                type: "string",
                description: "The resource name of the event (e.g., 'spaces/SPACE_ID/spaceEvents/EVENT_ID')",
              },
            },
            required: ["eventName"],
          },
        },
        {
          name: "list_space_events",
          description: "List events in a Google Chat space",
          inputSchema: {
            type: "object",
            properties: {
              spaceName: {
                type: "string",
                description: "The resource name of the space (e.g., 'spaces/AAAAAAAAAAA')",
              },
              pageSize: {
                type: "number",
                description: "Maximum number of events to return (default: 100)",
              },
              filter: {
                type: "string",
                description: "Filter expression for events",
              },
            },
            required: ["spaceName"],
          },
        },
      ];

      return { tools };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        await this.initializeAuth();

        switch (request.params.name) {
          case "list_spaces": {
            const pageSize = request.params.arguments?.pageSize || 100;
            const filter = request.params.arguments?.filter;

            const response = await this.chat.spaces.list({
              pageSize,
              filter,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "get_space": {
            const { spaceName } = request.params.arguments as { spaceName: string };

            const response = await this.chat.spaces.get({
              name: spaceName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "list_messages": {
            const { spaceName, pageSize = 50 } = request.params.arguments as {
              spaceName: string;
              pageSize?: number;
            };

            const response = await this.chat.spaces.messages.list({
              parent: spaceName,
              pageSize,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "get_message": {
            const { messageName } = request.params.arguments as { messageName: string };

            const response = await this.chat.spaces.messages.get({
              name: messageName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "send_message": {
            const { spaceName, text, threadKey } = request.params.arguments as {
              spaceName: string;
              text: string;
              threadKey?: string;
            };

            const response = await this.chat.spaces.messages.create({
              parent: spaceName,
              requestBody: {
                text,
              },
              messageReplyOption: threadKey ? "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD" : undefined,
              threadKey,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "reply_to_message": {
            const { spaceName, messageId, text } = request.params.arguments as {
              spaceName: string;
              messageId: string;
              text: string;
            };

            const response = await this.chat.spaces.messages.create({
              parent: spaceName,
              requestBody: {
                text,
                thread: {
                  name: `${spaceName}/threads/${messageId}`,
                },
              },
              messageReplyOption: "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD",
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "update_message": {
            const { messageName, text } = request.params.arguments as {
              messageName: string;
              text: string;
            };

            const response = await this.chat.spaces.messages.patch({
              name: messageName,
              updateMask: "text",
              requestBody: {
                text,
              },
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "delete_message": {
            const { messageName } = request.params.arguments as { messageName: string };

            await this.chat.spaces.messages.delete({
              name: messageName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: "Message deleted successfully",
                },
              ],
            };
          }

          case "list_members": {
            const { spaceName, pageSize = 100 } = request.params.arguments as {
              spaceName: string;
              pageSize?: number;
            };

            const response = await this.chat.spaces.members.list({
              parent: spaceName,
              pageSize,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          // Advanced Space Management
          case "create_space": {
            const { displayName, spaceType, externalUserAllowed, spaceThreadingState } = request.params.arguments as {
              displayName: string;
              spaceType?: string;
              externalUserAllowed?: boolean;
              spaceThreadingState?: string;
            };

            const requestBody: any = {
              displayName,
            };

            if (spaceType) requestBody.spaceType = spaceType;
            if (externalUserAllowed !== undefined) requestBody.externalUserAllowed = externalUserAllowed;
            if (spaceThreadingState) requestBody.spaceThreadingState = spaceThreadingState;

            const response = await this.chat.spaces.create({
              requestBody,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "update_space": {
            const { spaceName, displayName, spaceDetails } = request.params.arguments as {
              spaceName: string;
              displayName?: string;
              spaceDetails?: string;
            };

            const requestBody: any = {};
            const updateMask: string[] = [];

            if (displayName) {
              requestBody.displayName = displayName;
              updateMask.push("displayName");
            }
            if (spaceDetails) {
              requestBody.spaceDetails = { description: spaceDetails };
              updateMask.push("spaceDetails.description");
            }

            const response = await this.chat.spaces.patch({
              name: spaceName,
              updateMask: updateMask.join(","),
              requestBody,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "delete_space": {
            const { spaceName } = request.params.arguments as { spaceName: string };

            await this.chat.spaces.delete({
              name: spaceName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: `Space ${spaceName} deleted successfully`,
                },
              ],
            };
          }

          case "setup_space": {
            const { displayName, memberEmails } = request.params.arguments as {
              displayName: string;
              memberEmails: string[];
            };

            const response = await this.chat.spaces.setup({
              requestBody: {
                space: {
                  displayName,
                },
                memberships: memberEmails.map(email => ({
                  member: {
                    name: `users/${email}`,
                    type: "HUMAN",
                  },
                })),
              },
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "find_direct_message": {
            const { userName } = request.params.arguments as { userName: string };

            const response = await this.chat.spaces.findDirectMessage({
              name: userName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "complete_import_space": {
            const { spaceName } = request.params.arguments as { spaceName: string };

            const response = await this.chat.spaces.completeImport({
              name: spaceName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          // Member Management
          case "create_member": {
            const { spaceName, memberName, role } = request.params.arguments as {
              spaceName: string;
              memberName: string;
              role?: string;
            };

            const response = await this.chat.spaces.members.create({
              parent: spaceName,
              requestBody: {
                member: {
                  name: memberName,
                  type: "HUMAN",
                },
                role: role || "ROLE_MEMBER",
              },
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "get_member": {
            const { memberName } = request.params.arguments as { memberName: string };

            const response = await this.chat.spaces.members.get({
              name: memberName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "update_member": {
            const { memberName, role } = request.params.arguments as {
              memberName: string;
              role: string;
            };

            const response = await this.chat.spaces.members.patch({
              name: memberName,
              updateMask: "role",
              requestBody: {
                role,
              },
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "delete_member": {
            const { memberName } = request.params.arguments as { memberName: string };

            await this.chat.spaces.members.delete({
              name: memberName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: `Member ${memberName} removed successfully`,
                },
              ],
            };
          }

          // Reactions
          case "create_reaction": {
            const { messageName, emoji } = request.params.arguments as {
              messageName: string;
              emoji: string;
            };

            const response = await this.chat.spaces.messages.reactions.create({
              parent: messageName,
              requestBody: {
                emoji: {
                  unicode: emoji,
                },
              },
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "list_reactions": {
            const { messageName, pageSize = 100 } = request.params.arguments as {
              messageName: string;
              pageSize?: number;
            };

            const response = await this.chat.spaces.messages.reactions.list({
              parent: messageName,
              pageSize,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "delete_reaction": {
            const { reactionName } = request.params.arguments as { reactionName: string };

            await this.chat.spaces.messages.reactions.delete({
              name: reactionName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: `Reaction ${reactionName} removed successfully`,
                },
              ],
            };
          }

          // Attachments
          case "get_attachment": {
            const { attachmentName } = request.params.arguments as { attachmentName: string };

            const response = await this.chat.spaces.messages.attachments.get({
              name: attachmentName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          // Space Events
          case "get_space_event": {
            const { eventName } = request.params.arguments as { eventName: string };

            const response = await this.chat.spaces.spaceEvents.get({
              name: eventName,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          case "list_space_events": {
            const { spaceName, pageSize = 100, filter } = request.params.arguments as {
              spaceName: string;
              pageSize?: number;
              filter?: string;
            };

            const response = await this.chat.spaces.spaceEvents.list({
              parent: spaceName,
              pageSize,
              filter,
            });

            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(response.data, null, 2),
                },
              ],
            };
          }

          default:
            throw new Error(`Unknown tool: ${request.params.name}`);
        }
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Google Chat MCP server running on stdio");
  }
}

const server = new GoogleChatMCPServer();
server.run().catch(console.error);
