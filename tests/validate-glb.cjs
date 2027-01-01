const validator = require('gltf-validator'),
  fs = require('fs');
(async () => {
  for (const file of process.argv.length > 2
    ? process.argv.slice(2)
    : fs
        .readdirSync('output')
        .filter((file) => file.endsWith('.glb'))
        .map((file) => 'output/' + file)) {
    const report = await validator.validateBytes(new Uint8Array(fs.readFileSync(file)));
    if (report.issues.numErrors) process.exitCode = 1;
    console.log(
      file,
      report.issues.numErrors,
      report.issues.numWarnings,
      report.issues.messages.slice(0, 3),
      report.info.totalTriangleCount,
    );
  }
})();
