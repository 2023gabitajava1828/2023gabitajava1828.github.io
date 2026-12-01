import { Fragment, type ReactNode } from 'react';

/** A small, escaped reader for bundled prose. It never interprets HTML or links as code. */
function inline(value: string): ReactNode[] {
  return value
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part, index) =>
      part.startsWith('**') ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : part.startsWith('`') ? (
        <code dir="ltr" key={index}>
          {part.slice(1, -1)}
        </code>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    );
}
export function DocumentReader({ text }: { text: string }) {
  const lines = text.replace(/<a id="[a-z0-9-]+"><\/a>/g, '').split('\n'),
    blocks: ReactNode[] = [];
  for (let index = 0; index < lines.length; ) {
    const line = lines[index].trim();
    if (!line) {
      index++;
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const label = heading[2],
        anchor = /^MW-\d+/.exec(label)?.[0].toLowerCase();
      blocks.push(
        <h3 id={anchor} key={index} dir="auto">
          {inline(label)}
        </h3>,
      );
      index++;
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        const cells = lines[index]
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-+:?$/.test(cell))) rows.push(cells);
        index++;
      }
      blocks.push(
        <div className="table-scroll" key={index}>
          <table>
            <thead>
              <tr>
                {rows[0]?.map((cell, i) => (
                  <th key={i} dir="auto">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} dir="auto">
                      {inline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const paragraph = [line];
    index++;
    while (index < lines.length && lines[index].trim() && !/^(#|\|)/.test(lines[index])) {
      paragraph.push(lines[index].trim());
      index++;
    }
    blocks.push(
      <p key={index} dir="auto">
        {inline(paragraph.join(' '))}
      </p>,
    );
  }
  return <div className="document-reader">{blocks}</div>;
}
