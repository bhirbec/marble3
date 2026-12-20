# Reusable asset policy

Commit only a source that is rights-cleared, useful across future Marble3 videos and small enough
for ordinary Git review. Put its origin, author, licence, required credit, modifications and reuse
purpose in manifest.json before using it.

Do not commit final MP4s, render frames, caches, build output, browser data, secrets, logs or
one-off generated material. Keep a large or redistribution-restricted licensed source in the
existing external artifact store and commit only its metadata and retrieval/licence evidence.
Rendered-use permission alone does not permit redistributing the source.
