// Self-check for the pure parts of core.js. Run: node selftest.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(readFileSync(new URL('./core.js', import.meta.url), 'utf8'), { globalThis: ctx, console });
const { analyze, parseChats, constellation, readTags } = ctx.VaultGalaxy;

const d = analyze([
  { path: 'Plans/Launch.md', mtime: 1, text: '# Launch\n## Steps\nSee [[Budget]] and [notes](../Research/Notes%20A.md) and `README.md`. #launch #fff' },
  { path: 'Plans/Budget.md', mtime: 2, text: '---\ntags:\n  - money\n  - q4-plan\n---\n# Budget\nBack to [[Launch|the launch]] and [[Launch]] again.' },
  { path: 'Plans/README.md', mtime: 3, text: 'plans readme' },
  { path: 'Research/README.md', mtime: 3, text: 'research readme' },
  { path: 'Research/Notes A.md', mtime: 4, text: 'tags: none here\n```\n#notatag\n```' },
]);
const [launch, budget, plansReadme, , notesA] = d.nodes;
assert.equal(d.links.length, 3, 'three distinct links, duplicates and back-links merged');
assert.deepEqual([...launch.nb].sort(), [budget.id, plansReadme.id, notesA.id].sort(), 'same-folder README wins; encoded path resolves');
assert.equal(launch.sections, 2);
assert.deepEqual([...launch.tags], ['launch'], 'hex colours are not tags');
assert.deepEqual([...budget.tags].sort(), ['money', 'q4-plan'], 'front matter list, hyphens kept');
assert.equal(notesA.tags.size, 0, 'tags inside code fences are ignored');
assert.equal(d.groups.length, 2);
assert.ok(d.nodes.every(n => n.p.every(Number.isFinite) && n.g), 'every note has a position and a group');
assert.equal(readTags('---\ntags: [a, b-c]\n---').size, 2);

const chats = parseChats([
  { title: 'Plan trip', create_time: 1700000000, mapping: { a: { message: { author: { role: 'user' }, create_time: 1, content: { parts: ['Where should we go this summer?'] } } }, b: { message: null } } },
  { name: 'Plan trip', created_at: '2026-11-02T10:00:00Z', updated_at: '2026-11-03T10:00:00Z', chat_messages: [{ sender: 'human', text: 'hello there' }] },
  { nonsense: true },
]);
assert.equal(chats.length, 2, 'ChatGPT and Claude exports both parse; junk is skipped');
assert.ok(chats[0].path.startsWith('Chats/2023-11/') && chats[1].path.startsWith('Chats/2026-11/'));
assert.ok(chats[0].text.includes('**You:** Where'));

assert.equal(constellation(d.nodes).length, d.nodes.length - 1, 'a spanning tree joins every tagged note once');
assert.equal(analyze([]).groups.length, 0);
console.log('selftest ok');

// chats: the month folder keeps its name and each message counts as an idea
{
  const chat = parseChats([{ name: 'c', created_at: '2026-05-01T10:00:00Z', chat_messages: [{ sender: 'human', text: 'hello there' }, { sender: 'assistant', text: 'hi' }] }]);
  const a = analyze(chat);
  assert.equal(a.groups[0].label, '2026-05');
  assert.equal(a.nodes[0].sections, 2);
  console.log('chat checks ok');
}

// reader text: Markdown marks are dropped, the words stay
{
  const { plain } = ctx.VaultGalaxy;
  assert.equal(plain('- [[03 Reports/CONTINUE-HERE|Continue]] and [[Plans/ROADMAP]]: **now**'), '• Continue and ROADMAP: now');
  assert.equal(plain('| 01 Product | [docs](a/b.md) and `x.md` |'), '01 Product  ·  docs and x.md');
  console.log('reader checks ok');
}

// two pages share a name: a link that names the folder reaches the right one
{
  const a = analyze([{ path: 'a/README.md', text: '# A' }, { path: 'b/README.md', text: '# B' }, { path: 'Index.md', text: '[[b/README|B]]' }]);
  assert.equal(JSON.stringify(a.links), '[[2,1]]');
  console.log('link path checks ok');
}

// a bare name shared by pages in other groups is not guessed at
{
  const a = analyze([{ path: 'p1/x/README.md', text: '# A' }, { path: 'p2/y/README.md', text: '# B' }, { path: 'p3/z/Brief.md', text: 'see `README.md`' }]);
  assert.equal(a.links.length, 0);
  console.log('ambiguous link checks ok');
}

// groups of very different sizes never sit on top of each other
{
  const files = [];
  [60, 45, 20, 12, 9, 7, 6, 5, 5, 4, 30].forEach((n, g) => { for (let i = 0; i < n; i++) files.push({ path: 'g' + g + '/n' + i + '.md', text: '# n' }); });
  const a = analyze(files);
  let far = 0;
  for (const g of a.groups) {
    far = Math.max(far, Math.hypot(g.c[0], g.c[2]) + g.spread);
    for (const h of a.groups) if (g !== h) assert.ok(Math.hypot(g.c[0] - h.c[0], g.c[2] - h.c[2]) >= (g.spread + h.spread) * 0.85, g.key + ' overlaps ' + h.key);
  }
  assert.ok(far < 1000, 'the map still fits the home view: ' + far);
  console.log('layout checks ok, outer edge at', Math.round(far));
}

// a file that is not a note is still a page: full name, no headings or tags of its own, and notes can link to it
{
  const a = analyze([{ path: 'Added files/report.pdf', text: '# not a heading\n#nottag see `Plan.md`' }, { path: 'Plan.md', text: '# Plan\nread [[report.pdf]]' }]);
  assert.equal(a.nodes[0].name, 'report.pdf');
  assert.equal(a.nodes[0].sections, 0);
  assert.equal(a.nodes[0].tags.size, 0);
  assert.equal(JSON.stringify(a.links), '[[1,0]]');
  console.log('added file checks ok');
}

// pictures and removable copies are marked by whoever supplies the files; the marks carry through and a picture has no ideas of its own
{
  const a = analyze([{ path: '05 Images/shot.jpg', pic: true }, { path: 'Added files/photo.png', pic: true, removable: true }, { path: 'Plan.md', text: '# Plan' }]);
  assert.equal(JSON.stringify(a.nodes.map(n => [n.pic, n.removable, n.sections])), '[[true,false,0],[true,true,0],[false,false,1]]');
  assert.equal(a.nodes[0].name, 'shot.jpg');
  console.log('picture checks ok');
}
