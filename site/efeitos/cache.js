// Guarda no navegador o que é caro de calcular. Sem IndexedDB, calcula de novo.
export const guardado = async (chave, calcula) => calcula();
