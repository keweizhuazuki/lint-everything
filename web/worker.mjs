import { scan, supported, limits } from './engine/engine.mjs';
import { readJson } from './engine/data.mjs';

self.onmessage = async ({ data: { id, files, configText } }) => {
  try {
    if (new TextEncoder().encode(configText).length > limits.config)
      throw new Error('Config exceeds 256 KiB.');
    const config = readJson(configText, (rule, pos) => {
      throw new Error('Config — ' + rule + ' · L' + pos.line + ':' + pos.column);
    }).value;
    if (!files.some(file => supported(file.path))) throw new Error('No supported files selected.');
    const hints = new Map();
    const report = await scan(files, { config, evidence: true, officeHints: hints });
    if (!report.summary.files) throw new Error('No supported, included files to check.');
    self.postMessage({ id, report, hints });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
