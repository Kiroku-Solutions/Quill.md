# quill\.md

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0.0-blue.svg)](https://polyformproject.org/licenses/noncommercial/1.0.0)
[![Svelte v5](https://img.shields.io/badge/Svelte-v5-%23FF3E00.svg?logo=svelte)](https://svelte.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](http://makeapullrequest.com)

A markdown-based, local-first issue tracker that travels with your repository.

## Capabilities

- **Local-First Architecture:** Reads and writes markdown files directly to your local file system via the File System Access API. Your issues live in `.quill.md/issues/` right next to your code.
- **Remote Edit Mode:** Connect directly to GitHub or GitLab repositories via their REST APIs. Quill fetches and commits changes to a dedicated **orphan branch** (default: `quill-md`). This ensures your issues are version-controlled alongside your project but without polluting your main codebase's history!
- **Team projects:** A project administrator connects a repository and invites readers or editors. Members work in Quill using individual sessions. The optional HTTPS proxy stores Git credentials, authorizes each operation and synchronizes the selected branch. [Server setup](server/README.md#team-proxy)
- **Real-Time Collaboration:** Work with your team simultaneously using our standalone WebSocket server (powered by Hocuspocus/Yjs), allowing multiplayer editing of issues and boards.
- **Agile Methodologies on Demand:** Includes 20 built-in agile frameworks (Scrum, Kanban, SAFe, Spotify, etc.) natively translated to Spanish. The Setup Wizard instantly populates your workspace with the appropriate issue templates and workflows.
- **Dynamic Board Views:** Switch between List, Kanban, Gantt, and Graph views to visualize your workspace.
- **UML & Diagrams:** Built-in support for rendering Mermaid.js diagrams directly from Markdown blocks. Agentic workflows can seamlessly save UML/Mermaid images as renderable text blocks.
- **Data Integrity:** Computes and verifies SHA-256 hashes on every issue file to detect external modifications and prevent data corruption.
- **AI Integration (MCP):** Includes a standalone Model Context Protocol server (`quill-mcp-server`) that enables AI tools like Claude Desktop or Cursor to read and create issues directly in your local `.quill.md` workspace.

## Git Configuration for Data Integrity

Quill relies on cryptographic hashes (SHA-256) of your markdown files to detect external modifications and prevent data corruption. Because a hash represents the exact binary sequence of a file, changes to line endings (e.g., `CRLF` on Windows vs `LF` on Unix) will cause the cryptographic verification to fail, even if the text appears identical.

To prevent Git from automatically modifying the line endings of your issue files across different operating systems (via `core.autocrlf`), **you must add a `.gitattributes` file** to the root of any repository where you use Quill:

```text
.quill.md/** -text
```

This ensures Git treats all Quill data as binary, preserving cross-platform integrity and preventing false-positive integrity warnings in the UI.

## Tech Stack

Built with SvelteKit \+ Svelte 5 (Runes mode), powered by [`sv`](https://github.com/sveltejs/cli). Tailwind CSS 4 is used for styling.

## Developing

```sh
# Use pnpm strictly
pnpm install
pnpm dev
```

## Building

```sh
pnpm build
pnpm preview
```

## AI Integration (MCP Server)

quill.md comes with a standalone Model Context Protocol (MCP) server that allows AI assistants (like Claude Desktop, Cursor, or custom agents) to read, create, and manage your agile workspace directly.

Because the issues are stored as markdown files in the `.quill.md/` folder, your AI can keep your project documentation, epics, and tasks continuously updated without needing a web interface.

### Building the MCP Server

```sh
cd quill-mcp-server
npm install
npm run build
```

### Usage in Other Projects

You can use the quill MCP server to manage agile workflows in **any** repository. Simply provide the absolute path to your target project's root directory when starting the server. If the target project doesn't have a `.quill.md/` folder, the AI can initialize it using the `quill_init_preset` tool.

### Claude Desktop Configuration

Add the following to your Claude Desktop `claude_desktop_config.json` (adjusting the paths):

```json
{
	"mcpServers": {
		"quill": {
			"command": "node",
			"args": ["/path/to/quill.md/quill-mcp-server/dist/index.js", "/path/to/your/target/project"]
		}
	}
}
```

### Cursor Configuration

In Cursor's MCP settings, add a new server:

- **Type**: `command`
- **Name**: `quill`
- **Command**: `node /path/to/quill.md/quill-mcp-server/dist/index.js "/path/to/your/target/project"`

### Agent Skills

For the best results with agentic workflows, provide your AI agent with the instructions found in `.agents/skills/quill-skill/SKILL.md`. This skill enforces strict Agile rules (like BDD Acceptance Criteria, Fibonacci estimations, and UUID string relations) to ensure the AI generates high-quality, actionable tickets.

## Community

- **Contributing**: Please read our [Contributing Guide](./CONTRIBUTING.md) to learn about our development process, tech stack rules, and how to submit pull requests.
- **Code of Conduct**: We expect all contributors to adhere to our [Code of Conduct](./CODE_OF_CONDUCT.md).
- **Security**: For reporting vulnerabilities, see our [Security Policy](./SECURITY.md).

## License & Trademark

This project is licensed under the **PolyForm Noncommercial License 1.0.0**.

You are free to:

- Use this software for your own personal or internal projects.
- Self-host the software on your own servers for non-commercial purposes.
- Modify the source code for your own non-commercial use.

You may **NOT**:

- Use this software for any commercial purpose (e.g., selling it, offering it as a SaaS product, or using it to directly generate revenue).
- Remove the copyright notices.
- Distribute forks or modified versions using the "quill.md" name, logos, or branding (which are trademarks of Kiroku Solutions).

See the [LICENSE](./LICENSE) file for the full text of the license.
