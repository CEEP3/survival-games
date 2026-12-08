/// <reference path="../pb_data/types.d.ts" />
// Survival Games : ménage des messages de mise en relation de plus de 6 heures, toutes les 30 minutes.
cronAdd("survival_menage_salons", "*/30 * * * *", () => {
  const limite = new Date(Date.now() - 6 * 3600000).toISOString().replace("T", " ");
  $app.db().newQuery("DELETE FROM survival_salons WHERE created < {:t}").bind({ t: limite }).execute();
});
