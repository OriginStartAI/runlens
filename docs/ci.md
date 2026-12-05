# Optional CI

The repository includes dependency-free test commands that can run in GitHub Actions or another CI system. The initial release does not claim a hosted CI run; tests were executed locally before publication.

A Linux job needs Node.js 20+ and Python 3.10+. From the checkout run:

```sh
npm test
npm run check
python -m unittest discover -s tests -p "test_*.py"
```

Set Python's executable command to `python` in that runner; the cross-language JavaScript test calls it explicitly. Do not inject production API keys: all tests and examples are synthetic and offline. If your organization adds a workflow, choose action versions under its own supply-chain policy.
