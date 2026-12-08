/// <reference path="../pb_data/types.d.ts" />
// Survival Games : messages de mise en relation des salons privés sans serveur de jeu (mode ?p2p).
// On ne lit que les messages de son salon (?code=XXXX, aussi pour le temps réel) ; personne ne modifie ni
// n'efface. Ménage après 6 heures (survival-games.pb.js).
migrate((app) => {
  app.save(new Collection({
    type: "base", name: "survival_salons",
    listRule: "code = @request.query.code", viewRule: null,
    createRule: "", updateRule: null, deleteRule: null,
    fields: [
      { name: "code", type: "text", required: true, min: 4, max: 4, pattern: "^[A-Z0-9]{4}$" },
      { name: "sender", type: "text", required: true, max: 40 },
      { name: "payload", type: "json", required: true, maxSize: 8000 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ],
    indexes: [
      "CREATE INDEX idx_survival_salons_code ON survival_salons (code, created)",
      "CREATE INDEX idx_survival_salons_created ON survival_salons (created)",
    ],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId("survival_salons"));
});
