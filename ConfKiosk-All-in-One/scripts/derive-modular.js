#!/usr/bin/env node
/**
 * derive-modular.js - builds a standalone, single-module Apps Script
 * project under ../ConfKiosk-Modular/<module>/ out of this combined
 * project's own source, rather than that folder being hand-maintained
 * separately (the project's own decided rule: "build a feature in
 * combined version, abstract it to modular one, push it together").
 *
 * What "derive" means here, concretely: copy the whole kernel
 * (src/kernel/*.gs, unmodified) plus just the chosen module's own
 * files (src/<module>/*.gs and src/<module>/ui/*.html, unmodified)
 * into a fresh src/ tree, plus appsscript.json and a matching subset
 * of the Node test suite. No kernel file needs editing to do this:
 * every kernel seam (MODULE_SETUP_FNS_ in Setup.gs, MODULE_DOGET_FNS_
 * in Web.gs, README_MODULE_FNS_ in ReadMe.gs) is a list of function
 * *names* as strings, checked with `typeof fn === 'function'` before
 * ever being called - so a seam entry naming a module whose files
 * were not copied (e.g. 'certifySetup_' when only tickets/ was
 * copied) is silently skipped at runtime, exactly as it already is
 * for "talks" today, which is real but genuinely not built yet. This
 * is what makes deriving a safe, mechanical copy rather than a
 * rewrite: the exact same kernel code runs in both the combined
 * project and every modular derivation, so there is only ever one
 * kernel to keep correct.
 *
 * Usage: node scripts/derive-modular.js <certify|pulse|tickets|talks>
 *        node scripts/derive-modular.js --all   (every module with a src/<module> folder)
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const modularRoot = path.join(root, '..', 'ConfKiosk-Modular');

// Which test/*.js files belong to each module (plus their loader, where
// one exists). Kernel's own tests are always included, since every
// derived build carries the full kernel.
const KERNEL_TEST_FILES = ['load.js', 'sheetstore.test.js', 'config.test.js'];
const MODULE_TEST_FILES = {
  certify: ['codes.test.js', 'email-template.test.js', 'fields.test.js', 'cert-types.test.js'],
  pulse: ['pulse-load.js', 'pulse-config.test.js', 'pulse-questions.test.js', 'pulse-responses.test.js', 'pulse-attendees.test.js', 'pulse-mailer.test.js'],
  tickets: ['tickets-questionbank.test.js', 'tickets-checkin-dates.test.js', 'tickets-payment-qr.test.js'],
  talks: []
};

function copyFileInto(srcPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcPath, path.join(destDir, path.basename(srcPath)));
}

function copyDirFlat(srcDir, destDir, filterExt) {
  if (!fs.existsSync(srcDir)) return [];
  const copied = [];
  fs.readdirSync(srcDir).forEach((name) => {
    const srcPath = path.join(srcDir, name);
    if (fs.statSync(srcPath).isFile()) {
      if (!filterExt || filterExt.some((ext) => name.endsWith(ext))) {
        copyFileInto(srcPath, destDir);
        copied.push(path.join(destDir, name));
      }
    }
  });
  return copied;
}

function deriveOne(moduleName) {
  const moduleSrcDir = path.join(root, 'src', moduleName);
  if (!fs.existsSync(moduleSrcDir)) {
    console.error(`No src/${moduleName}/ in the combined project - nothing to derive yet.`);
    process.exitCode = 1;
    return;
  }

  const outDir = path.join(modularRoot, moduleName);

  // Clean slate, but keep a real .clasp.json (the link created by
  // `clasp create`), same precaution as certify's own build.js. Some
  // environments (a connected folder with delete permission not yet
  // granted) refuse the delete outright - in that case this falls back
  // to overwriting in place rather than failing the whole derive; every
  // file this script writes is freshly copied or generated anyway, so
  // the only real risk is a stale file from a past derive that the
  // current source no longer produces (rare, and caught by re-deriving
  // after granting delete permission, or by `git status` on the folder).
  const claspLink = path.join(outDir, '.clasp.json');
  const savedClaspLink = fs.existsSync(claspLink) ? fs.readFileSync(claspLink) : null;
  try {
    fs.rmSync(outDir, { recursive: true, force: true });
  } catch (err) {
    console.warn(`  (could not clear ${path.relative(root, outDir)}/ first - ${err.code || err.message} - overwriting in place instead)`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  if (savedClaspLink) fs.writeFileSync(claspLink, savedClaspLink);

  const copied = [];

  // Kernel - every file, unmodified. Includes kernel/ui/ (the shared
  // stylesheet every module's own pages include) alongside the .gs
  // files - easy to miss since this started as a .gs-only kernel
  // before the shared design system existed.
  copied.push(...copyDirFlat(path.join(root, 'src', 'kernel'), path.join(outDir, 'src', 'kernel'), ['.gs']));
  copied.push(...copyDirFlat(path.join(root, 'src', 'kernel', 'ui'), path.join(outDir, 'src', 'kernel', 'ui'), ['.html']));

  // The one module's own files, unmodified.
  copied.push(...copyDirFlat(moduleSrcDir, path.join(outDir, 'src', moduleName), ['.gs']));
  copied.push(...copyDirFlat(path.join(moduleSrcDir, 'ui'), path.join(outDir, 'src', moduleName, 'ui'), ['.html']));

  // Manifest.
  copyFileInto(path.join(root, 'appsscript.json'), outDir);
  copied.push(path.join(outDir, 'appsscript.json'));

  // Test suite: kernel's own tests + this module's own tests.
  const testFiles = KERNEL_TEST_FILES.concat(MODULE_TEST_FILES[moduleName] || []);
  const outTestDir = path.join(outDir, 'test');
  testFiles.forEach((f) => {
    const srcPath = path.join(root, 'test', f);
    if (fs.existsSync(srcPath)) {
      copyFileInto(srcPath, outTestDir);
      copied.push(path.join(outTestDir, f));
    }
  });
  const runAll = [
    '#!/usr/bin/env node',
    '/**',
    ` * Derived by scripts/derive-modular.js from ConfKiosk-All-in-One - do not`,
    ' * hand-edit this list; it is regenerated on every derive.',
    ' */',
    'const path = require(\'path\');',
    `const tests = ${JSON.stringify(testFiles.filter((f) => f.endsWith('.test.js')), null, 2)};`,
    'let failed = 0;',
    "console.log('Running tests:\\n');",
    'tests.forEach((file) => {',
    '  try {',
    '    require(path.join(__dirname, file))();',
    "    console.log('  ' + file + ': passed');",
    '  } catch (err) {',
    '    failed++;',
    "    console.error('  ' + file + ': FAILED');",
    "    console.error('    ' + err.message);",
    '  }',
    '});',
    "console.log('');",
    "if (failed) { console.error(failed + ' test file(s) failed.'); process.exit(1); }",
    "console.log('All tests passed.');",
    ''
  ].join('\n');
  fs.writeFileSync(path.join(outTestDir, 'run-all.js'), runAll);
  copied.push(path.join(outTestDir, 'run-all.js'));

  // This module's own doc from the combined project (what changed from
  // its pre-kernel original) - useful on its own even without the rest
  // of the repo around, since a modular build is meant to be
  // distributable on its own (Drive's "Make a copy").
  const moduleDocSrc = path.join(root, 'docs', moduleName + '.md');
  if (fs.existsSync(moduleDocSrc)) {
    copyFileInto(moduleDocSrc, path.join(outDir, 'docs'));
    copied.push(path.join(outDir, 'docs', moduleName + '.md'));
  }

  // package.json - standalone, independent of the combined project's own.
  const pkg = {
    name: 'confkiosk-' + moduleName,
    version: '0.1.0',
    private: true,
    description: `ConfKiosk ${moduleName} - a standalone single-module build, derived from ConfKiosk-All-in-One. Do not hand-edit the src/ or test/ files here; re-run derive-modular.js instead.`,
    scripts: { test: 'node test/run-all.js' }
  };
  fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  copied.push(path.join(outDir, 'package.json'));

  // clasp plumbing - same minimal .claspignore as certify's own build
  // output (gitignore syntax: !*.gs/!*.html un-ignore at every depth).
  fs.writeFileSync(path.join(outDir, '.claspignore'), '**/**\n!*.gs\n!*.html\n!appsscript.json\n');
  fs.writeFileSync(path.join(outDir, '.clasp.json.example'), JSON.stringify({ scriptId: 'PASTE-YOUR-SCRIPT-ID-HERE', rootDir: 'src' }, null, 2) + '\n');

  const needsCheckinPin = moduleName === 'tickets';
  const moduleDocLines = fs.existsSync(moduleDocSrc)
    ? [`See [\`docs/${moduleName}.md\`](docs/${moduleName}.md) for what changed from this module's original, pre-kernel version.`, '']
    : [];
  const checkinStepLines = needsCheckinPin
    ? [
        '5. If you plan to use check-in: add each desk volunteer from the',
        '   admin page\'s "Check-in staff" section (an email + an',
        '   auto-generated PIN). They log in with that email and PIN on the',
        '   check-in page instead of signing in to Google - the check-in page',
        `   is \`<url>/exec?module=${moduleName}&page=checkin\`, on the`,
        '   **public** deployment, not the admin one.',
        ''
      ]
    : [];

  const readmeLines = [
    `# ConfKiosk - ${moduleName} (standalone)`,
    '',
    `A standalone, single-module build of ${moduleName} - one Apps Script`,
    'project, one Sheet, deployable entirely on its own without the rest of',
    'the ConfKiosk repo. Generated by',
    '`ConfKiosk-All-in-One/scripts/derive-modular.js`. **Do not hand-edit anything',
    'under `src/`, `test/` or `docs/` here** - change the source in',
    '`ConfKiosk-All-in-One/` and re-run the derive script instead, or your change',
    'will be silently overwritten the next time someone derives this folder again.',
    '',
    'It carries the *entire* kernel (`src/kernel/`), unmodified, alongside just',
    `this module's own files (\`src/${moduleName}/\`) - the same kernel code that`,
    'runs in the combined ConfKiosk project, so there is only one kernel to keep',
    'correct. Every kernel seam is a list of function names checked with',
    '`typeof fn === \'function\'` before being called, so the kernel works exactly',
    'the same here with only one module present as it does with all of them.',
    ''
  ].concat(moduleDocLines).concat([
    '## Deploy this',
    '',
    '1. In Google Drive: New > More > Google Apps Script, to create a',
    '   standalone project (or copy each file below into a new project with',
    '   matching names - `.gs` files as Script files, `.html` files as HTML',
    '   files, keeping the `kernel/`-vs-own-module grouping only as a naming',
    '   convention, since Apps Script itself has no folders; `appsscript.json`',
    '   via the editor\'s gear icon > "Show appsscript.json manifest file").',
    '2. In the Apps Script editor, pick **setupEverything** from the function',
    '   dropdown and click **Run**. Approve the permissions prompt yourself.',
    '   You\'ll get an email with a link to your new event Sheet.',
    '3. Open that Sheet. Your own email is already in the **Admins** tab.',
    '   Start with the **ReadMe** tab, then fill in **Config** and this',
    '   module\'s own tabs for your event.',
    '4. Back in the Apps Script editor, create **two** deployments',
    '   (Deploy > New deployment, twice):',
    '   - **Public** - Execute as **Me**, access **Anyone**. This is the',
    `     participant-facing link: \`<url>/exec?module=${moduleName}\`.`,
    '   - **Admin** - Execute as **User accessing the web app**, access',
    '     **Anyone with a Google account**. The admin pages:',
    `     \`<url>/exec?module=${moduleName}&page=admin\`. Each admin additionally`,
    '     needs **Sheet edit access** (Share the Sheet with them), since the',
    '     code now runs as them, not as you. Paste this deployment\'s URL into',
    '     the Config tab\'s `AdminDeploymentUrl` row.'
  ]).concat(checkinStepLines).concat([
    'Running `setupEverything` again later is safe - it checks for an existing',
    'Sheet ID first and never overwrites organiser data.',
    '',
    '## Why `?module=` is still in every URL',
    '',
    'The kernel routes by `?module=` even when only one module is present,',
    'so the URL shape (and the admin/check-in split) matches the combined',
    'project exactly - nothing to relearn if you later add more modules by',
    'switching to `ConfKiosk-All-in-One` instead.',
    '',
    '## Tests',
    '',
    '`npm test` runs this module\'s own Node test suite plus the kernel\'s -',
    'useful before deploying a change, though nothing here has been run on',
    'real Apps Script yet (see the repo\'s own `docs/OVERVIEW.md`).',
    ''
  ]);
  const readme = readmeLines.join('\n');
  fs.writeFileSync(path.join(outDir, 'README.md'), readme);
  copied.push(path.join(outDir, 'README.md'));

  console.log(`Derived ${moduleName} -> ${path.relative(root, outDir)}/ (${copied.length} files)`);
}

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node scripts/derive-modular.js <module|--all>');
  process.exit(1);
}

function looksLikeAModule(name) {
  if (name === 'kernel') return false;
  const dir = path.join(root, 'src', name);
  if (!fs.statSync(dir).isDirectory()) return false;
  // A real module has at least one .gs file of its own directly under
  // src/<name> - guards against a stray empty directory (such as a
  // leftover src/ui/, never a module in its own right) being picked up
  // as one by --all.
  return fs.readdirSync(dir).some((f) => f.endsWith('.gs'));
}

if (arg === '--all') {
  fs.readdirSync(path.join(root, 'src'))
    .filter(looksLikeAModule)
    .forEach(deriveOne);
} else {
  deriveOne(arg);
}
