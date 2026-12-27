# Garde du socket Docker en liste blanche : un seul fichier, aucune dépendance.
FROM node:22-alpine
WORKDIR /guard
COPY guard.mjs ./guard.mjs
# Utilisateur non root ; l'accès au socket passe par le groupe docker de l'hôte (group_add).
USER 65534:65534
EXPOSE 2375
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:2375/healthz >/dev/null || exit 1
CMD ["node", "/guard/guard.mjs"]
