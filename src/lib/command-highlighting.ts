type TokenKind = 'command' | 'symbol' | 'flag' | 'argument' | 'quote' | 'space';

type CommandToken = { text: string; kind: TokenKind; offset: number };

export function highlightCommand(command: string): CommandToken[] {
  const pattern = /"(?:\\[\s\S]|[^"\\])*"?|'[^']*'?|\r\n|[\r\n]|[^\S\r\n]+|&&|\|\||>>|<<|[|;&<>]|(?:\\[^\r\n]|[^\s"'|;&<>\\])+|[\s\S]/g;
  let expectsCommand = true;

  return Array.from(command.matchAll(pattern), ({ 0: text, index: offset }) => {
    let kind: TokenKind;
    if (/^\s+$/.test(text)) {
      if (/[\r\n]/.test(text)) expectsCommand = true;
      kind = 'space';
    } else if (/^(?:&&|\|\||[|;&])$/.test(text)) {
      expectsCommand = true;
      kind = 'symbol';
    } else if (/^[<>]+$/.test(text) || (expectsCommand && text === '$')) {
      kind = 'symbol';
    } else if (/^["']/.test(text)) {
      kind = 'quote';
      expectsCommand = false;
    } else if (expectsCommand) {
      kind = 'command';
      expectsCommand = false;
    } else {
      kind = /^-{1,2}[a-z]/i.test(text) ? 'flag' : 'argument';
    }
    return { text, kind, offset };
  });
}
