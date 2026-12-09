#!/usr/bin/env node
/**
 * Cursor project hook: block risky MCP + shell commands in studio worktrees.
 * stdin: JSON per cursor.com/docs/hooks
 * stdout: { permission, user_message?, agent_message? }
 * exit 0 always (permission conveyed via JSON); exit 2 also means deny per docs.
 */

const CHUNK = [];
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => CHUNK.push(d));
process.stdin.on('end', () => {
  let input = {};
  try {
    input = JSON.parse(CHUNK.join(''));
  } catch {
    process.stdout.write(
      JSON.stringify({
        permission: 'deny',
        user_message: 'STUDIO: blocked',
        agent_message: 'studio-guard: invalid JSON on stdin',
      }),
    );
    process.exit(0);
  }

  const command = String(input.command ?? '');
  const cwd = String(input.cwd ?? '');
  const mcpServer = String(input.mcp_server_name ?? '').toLowerCase();
  const toolName = String(input.tool_name ?? '').toLowerCase();
  const cloudAgentDelivery = input.sandbox === true || /\/agent\/repos\//.test(cwd);

  const denyMcp =
    /supabase|clickup|vercel|github/.test(mcpServer) || /supabase|clickup|vercel|github/.test(toolName);

  const denyShell =
    (/\bgit\b.*\bpush\b/i.test(command) && !cloudAgentDelivery) ||
    /\bgh\b\s+(pr|issue|repo)/i.test(command) ||
    /\bvercel\b/i.test(command);

  if (denyMcp || denyShell) {
    process.stdout.write(
      JSON.stringify({
        permission: 'deny',
        user_message: 'STUDIO: blocked',
        agent_message: 'studio-guard: command or MCP server blocked for UI Studio branch',
      }),
    );
    process.exit(0);
  }

  process.stdout.write(JSON.stringify({ permission: 'allow' }));
  process.exit(0);
});