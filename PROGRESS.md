# Progress

- Bulk GG.deals ceny: ověřeno, že chybné testy používaly přístupný název role `status` místo viditelného textu. Přímá kontrola v JSDOM ukázala `roleQueryWithNameMatches: false`; po přechodu na `findByText` test dokončil načtení všech 20 řádků.
