const fs = require('fs');
const path = require('path');
const parts = ['core', 'lisp', 'csg', 'ai'].map(n => fs.readFileSync(path.join(__dirname, 'src', n + '.js'), 'utf8'));
const out = `(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CadEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
${parts.join('\n')}
return { VERSION: '1.0', snap, prismOutline, polyArea2, fmt, fmtPt, Mat, normalizeModel, checkStructure, canonicalize, genLisp, genFusion,
  runLisp, evaluateModel, BspBackend, ManifoldBackend, renderData, buildAnalyzePrompt, buildRefinePrompt,
  buildManualPrompt, buildComparePrompt, normalizeAnalysis, analysisForPrompt, extractJson, opLabel, CMD_NAME, PRIMS, sanitizeName, bakeFrame, opMatrix, makeZip, fusionManifest, homography, hApply, detectSheet, warpImage, enhanceGray, quadArea, quadConvex, quadAspect, contentBox, otsu };
});
`;
fs.writeFileSync(path.join(__dirname, 'dist', 'engine.js'), out);
console.log('engine.js', out.length, 'B');
