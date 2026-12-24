import { createBank, createPerson, deleteBank, deletePerson, getBanks, getPeople, importPeople } from "@/lib/api";

export const peopleService = {
  list: getPeople,
  create: createPerson,
  remove: deletePerson,
  importFile: importPeople,
  listBanks: getBanks,
  createBank,
  deleteBank,
};
