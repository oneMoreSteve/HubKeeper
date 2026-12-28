# Docker socket guard with an allow list: a single file, no dependency.
FROM node:26-alpine
WORKDIR /guard
COPY guard.mjs ./guard.mjs
# Non-root user; access to the socket goes through the host's docker group (group_add).
USER 65534:65534
EXPOSE 2375
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:2375/healthz >/dev/null || exit 1
CMD ["node", "/guard/guard.mjs"]
