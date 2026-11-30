import {
  type JsonSchemaDescription,
  type JsonSchemaTextSegment,
  parseSchemaDescription,
  splitTextSegments,
} from '@/modules/plugin/utils/json-schema-description.util.ts'

describe('parseSchemaDescription', () => {
  it.each([undefined, '', '  \n\n  '])('returns no text for the description %j', description => {
    expect(parseSchemaDescription(description)).toEqual({ text: undefined, exampleGroups: [] })
  })

  it.each(['<br>', '<br/>', '<br />', '<BR>'])('puts the text after a %s on its own line', lineBreak => {
    expect(
      parseSchemaDescription(
        `Specify that the IdP should always sign the assertions${lineBreak}Note: either one must be signed.`
      )
    ).toEqual({
      text: 'Specify that the IdP should always sign the assertions\nNote: either one must be signed.',
      exampleGroups: [],
    })
  })

  it.each<[string, string, JsonSchemaDescription]>([
    [
      'puts each paragraph on its own line and keeps the code spans',
      'Paths to CA.\n\nFor AD, it can also be `<user>@<domain>`.',
      { text: 'Paths to CA.\nFor AD, it can also be `<user>@<domain>`.', exampleGroups: [] },
    ],
    [
      'keeps the inline examples in the text',
      'Field to use as the XO username (e.g. `displayName`, `username` or `email`)',
      { text: 'Field to use as the XO username (e.g. `displayName`, `username` or `email`)', exampleGroups: [] },
    ],
    [
      'extracts lists of examples with the paragraph introducing them',
      `
Filter used to find the user.

For LDAP you can try something like:

- \`(&(uid={{name}})(memberOf=<group DN>))\`

For Microsoft Active Directory:

- \`(cn={{name}})\`
- \`(sAMAccountName={{name}}@<domain>)\` (replace \`<domain>\` by your own domain)
`,
      {
        text: 'Filter used to find the user.',
        exampleGroups: [
          { caption: 'For LDAP you can try something like:', values: ['(&(uid={{name}})(memberOf=<group DN>))'] },
          {
            caption: 'For Microsoft Active Directory:',
            values: ['(cn={{name}})', '(sAMAccountName={{name}}@<domain>)'],
          },
        ],
      },
    ],
    [
      'keeps the help text when a list directly follows it',
      'Choose one of:\n\n- `foo`\n- `bar`',
      { text: 'Choose one of:', exampleGroups: [{ caption: undefined, values: ['foo', 'bar'] }] },
    ],
    [
      'keeps a list without code spans as text',
      'Options:\n\n- first\n- second',
      { text: 'Options:\n- first - second', exampleGroups: [] },
    ],
  ])('%s', (_, description, expected) => {
    expect(parseSchemaDescription(description)).toEqual(expected)
  })
})

describe('splitTextSegments', () => {
  it.each<[string, string, JsonSchemaTextSegment[]]>([
    ['returns no segment for an empty text', '', []],
    [
      'returns the whole text without code span',
      'Where to look for the groups.',
      [{ kind: 'text', text: 'Where to look for the groups.' }],
    ],
    [
      'splits the text around the code spans',
      'Must be unique. e.g.: `dn` or `uid`',
      [
        { kind: 'text', text: 'Must be unique. e.g.: ' },
        { kind: 'code', text: 'dn' },
        { kind: 'text', text: ' or ' },
        { kind: 'code', text: 'uid' },
      ],
    ],
    [
      'starts with the code span the text starts with',
      '`dn` is unique',
      [
        { kind: 'code', text: 'dn' },
        { kind: 'text', text: ' is unique' },
      ],
    ],
    [
      'turns the HTML links into links',
      'See the <a href="https://docs.xen-orchestra.com/backups#backups-execution" rel="noopener noreferrer" target="_blank">job\'s runId</a> or `runId`',
      [
        { kind: 'text', text: 'See the ' },
        { kind: 'link', text: "job's runId", href: 'https://docs.xen-orchestra.com/backups#backups-execution' },
        { kind: 'text', text: ' or ' },
        { kind: 'code', text: 'runId' },
      ],
    ],
    [
      'keeps the HTML links which do not point to a web page as text',
      '<a href="javascript:alert(1)">click</a>',
      [{ kind: 'text', text: '<a href="javascript:alert(1)">click</a>' }],
    ],
  ])('%s', (_, text, expected) => {
    expect(splitTextSegments(text)).toEqual(expected)
  })
})
