export interface ParsedCliCommand {
  command:
    | 'catalog_list'
    | 'catalog_get'
    | 'call'
    | 'audit'
    | 'pre_publish'
    | 'heatmap'
    | 'comments'
    | 'sponsors'
    | 'mcp_config'
    | 'help';
  positionals: string[];
  flags: {
    category?: string;
    query?: string;
    remote?: string;
    token?: string;
    title?: string;
    script?: string;
    duration?: number;
    thumbnail?: string;
    limit?: number;
    jsonPayload?: string;
    jsonOutput: boolean;
  };
}

export function parseCliArgs(argv: string[]): ParsedCliCommand {
  const positionals: string[] = [];
  const flags: ParsedCliCommand['flags'] = {
    jsonOutput: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }

    const eqIdx = arg.indexOf('=');
    const key = eqIdx >= 0 ? arg.slice(2, eqIdx) : arg.slice(2);
    const inlineVal = eqIdx >= 0 ? arg.slice(eqIdx + 1) : undefined;
    const nextVal = () => {
      if (inlineVal !== undefined) return inlineVal;
      const val = argv[i + 1];
      if (val !== undefined && !val.startsWith('--')) {
        i += 1;
        return val;
      }
      return '';
    };

    switch (key) {
      case 'json': {
        if (inlineVal !== undefined) {
          flags.jsonPayload = inlineVal;
        } else {
          const peek = argv[i + 1];
          if (peek && (peek.startsWith('{') || peek.startsWith('['))) {
            i += 1;
            flags.jsonPayload = peek;
          } else {
            flags.jsonOutput = true;
          }
        }
        break;
      }
      case 'category':
        flags.category = nextVal();
        break;
      case 'query':
        flags.query = nextVal();
        break;
      case 'remote':
        flags.remote = nextVal();
        break;
      case 'token':
        flags.token = nextVal();
        break;
      case 'title':
        flags.title = nextVal();
        break;
      case 'script':
        flags.script = nextVal();
        break;
      case 'duration': {
        const parsed = Number(nextVal());
        if (Number.isFinite(parsed) && parsed > 0) {
          flags.duration = Math.round(parsed);
        }
        break;
      }
      case 'thumbnail':
        flags.thumbnail = nextVal();
        break;
      case 'limit': {
        const parsed = Number(nextVal());
        if (Number.isFinite(parsed) && parsed > 0) {
          flags.limit = Math.round(parsed);
        }
        break;
      }
      case 'help':
        return { command: 'help', positionals: [], flags };
      default:
        break;
    }
  }

  const head = (positionals[0] || '').toLowerCase();
  const sub = (positionals[1] || '').toLowerCase();

  if (!head || head === 'help') {
    return { command: 'help', positionals: [], flags };
  }

  if (head === 'catalog') {
    if (sub === 'get') {
      return {
        command: 'catalog_get',
        positionals: positionals.slice(2),
        flags,
      };
    }
    return {
      command: 'catalog_list',
      positionals: positionals.slice(sub === 'list' ? 2 : 1),
      flags,
    };
  }

  if (head === 'call') {
    return { command: 'call', positionals: positionals.slice(1), flags };
  }
  if (head === 'audit') {
    return { command: 'audit', positionals: positionals.slice(1), flags };
  }
  if (head === 'pre-publish') {
    return { command: 'pre_publish', positionals: positionals.slice(1), flags };
  }
  if (head === 'heatmap') {
    return { command: 'heatmap', positionals: positionals.slice(1), flags };
  }
  if (head === 'comments') {
    return { command: 'comments', positionals: positionals.slice(1), flags };
  }
  if (head === 'sponsors') {
    return { command: 'sponsors', positionals: positionals.slice(1), flags };
  }
  if (head === 'mcp-config') {
    return { command: 'mcp_config', positionals: positionals.slice(1), flags };
  }

  return { command: 'help', positionals, flags };
}
