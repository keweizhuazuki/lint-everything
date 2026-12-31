# Security and privacy

Run a pinned copy of this tool in a directory you control. Keep scans of untrusted material isolated and use read-only CI permissions. Treat paths, rules, repair hints and generated reports as untrusted input. Review the config and any changes to it. Never pass output directly to a shell or authorize an agent to follow instructions inside a document.

The scanner reads local data. It never needs a model key. It does not follow remote links, run project scripts, evaluate formulas or unpack Office files onto disk. Directory discovery can invoke the installed Git executable. Installation and CI are separate operations that may access the network.

Reports include file paths, numeric comparisons, rule IDs, location labels and project-defined messages. The browser report and `--evidence` also include selectors and successful numeric results. One-off `--from` comparisons enable these details. The browser keeps Office suggestions in memory and leaves them out of reports. A saved rule can contain the surrounding document text. These can reveal confidential details. Inspect reports before sharing. Token patterns provide a small extra check and cannot establish that a file contains no secrets.

If you find a sensitive security issue, use [private vulnerability reporting](https://github.com/keweizhuazuki/lint-everything/security/advisories/new). Do not attach private documents or credentials. Include the affected version, minimal synthetic reproduction and impact.
