import { google } from "googleapis";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import http from "http";
import { URL } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const TOKEN_PATH = path.join(process.cwd(), "token.json");
const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");

async function authenticate() {
  try {
    // Load credentials
    const credentials = JSON.parse(await fs.readFile(CREDENTIALS_PATH, "utf-8"));
    const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

    const oauth2Client = new google.auth.OAuth2(
      client_id,
      client_secret,
      redirect_uris[0]
    );

    // Generate auth url
    // add :8080 to redirect uri for local server
    oauth2Client.redirectUri = `http://localhost:8080`;
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: SCOPES,
    });

    console.log("Authorize this app by visiting this url:", authUrl);
    console.log("\nWaiting for authentication...");

    // Create a local server to receive the OAuth callback
    const code = await new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        try {
          const url = new URL(req.url, `http://localhost:${server.address().port}`);
          if (url.pathname === "/") {
            const code = url.searchParams.get("code");
            if (code) {
              res.writeHead(200, { "Content-Type": "text/html" });
              res.end(
                "<html><body><h1>Authentication successful!</h1><p>You can close this window and return to the terminal.</p></body></html>"
              );
              server.close();
              resolve(code);
            }
          }
        } catch (error) {
          reject(error);
        }
      });

      server.listen(8080, () => {
        const port = server.address().port;
        console.log(`\nLocal server listening on port ${port}`);
        console.log(`If the browser doesn't open automatically, visit: ${authUrl}`);

        // Try to open the browser
        import("open").then((open) => {
          open.default(authUrl);
        }).catch(() => {
          console.log("Could not open browser automatically. Please visit the URL above.");
        });
      });
    });

    // Exchange code for tokens
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Save tokens
    await fs.writeFile(TOKEN_PATH, JSON.stringify(tokens, null, 2));
    console.log("\nAuthentication successful! Token saved to", TOKEN_PATH);
    console.log("You can now use the Google Chat MCP server.");
  } catch (error) {
    console.error("Error during authentication:", error.message);
    if (error.code === "ENOENT") {
      console.error(
        "\nMake sure credentials.json exists in the project root directory."
      );
    }
    process.exit(1);
  }
}

authenticate();
