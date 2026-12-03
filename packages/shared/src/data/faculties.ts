/**
 * Official list of all 18 LMU Munich faculties in English and German.
 */
import type { Faculty } from '../schemas/campus.ts';

export const FACULTIES: readonly Faculty[] = [
  { id: '01', number: '01', name: { en: 'Catholic Theology', de: 'Katholisch-Theologische Fakultät' } },
  { id: '02', number: '02', name: { en: 'Protestant Theology', de: 'Evangelisch-Theologische Fakultät' } },
  { id: '03', number: '03', name: { en: 'Faculty of Law', de: 'Juristische Fakultät' } },
  { id: '04', number: '04', name: { en: 'Munich School of Management', de: 'Fakultät für Betriebswirtschaft' } },
  { id: '05', number: '05', name: { en: 'Faculty of Economics', de: 'Volkswirtschaftliche Fakultät' } },
  { id: '07', number: '07', name: { en: 'Faculty of Medicine', de: 'Medizinische Fakultät' } },
  { id: '08', number: '08', name: { en: 'Faculty of Veterinary Medicine', de: 'Tierärztliche Fakultät' } },
  { id: '09', number: '09', name: { en: 'Faculty of History and the Arts', de: 'Fakultät für Geschichts- und Kunstwissenschaften' } },
  {
    id: '10',
    number: '10',
    name: {
      en: 'Philosophy, Philosophy of Science and the Study of Religion',
      de: 'Fakultät für Philosophie, Wissenschaftstheorie und Religionswissenschaft',
    },
  },
  { id: '11', number: '11', name: { en: 'Faculty of Psychology and Educational Sciences', de: 'Fakultät für Psychologie und Pädagogik' } },
  { id: '12', number: '12', name: { en: 'Faculty for the Study of Culture', de: 'Fakultät für Kulturwissenschaften' } },
  { id: '13', number: '13', name: { en: 'Faculty of Languages and Literatures', de: 'Fakultät für Sprach- und Literaturwissenschaften' } },
  { id: '15', number: '15', name: { en: 'Faculty of Social Sciences', de: 'Sozialwissenschaftliche Fakultät' } },
  {
    id: '16',
    number: '16',
    name: {
      en: 'Faculty of Mathematics, Informatics and Statistics',
      de: 'Fakultät für Mathematik, Informatik und Statistik',
    },
  },
  { id: '17', number: '17', name: { en: 'Faculty of Physics', de: 'Fakultät für Physik' } },
  { id: '18', number: '18', name: { en: 'Faculty of Chemistry and Pharmacy', de: 'Fakultät für Chemie und Pharmazie' } },
  { id: '19', number: '19', name: { en: 'Faculty of Biology', de: 'Fakultät für Biologie' } },
  { id: '20', number: '20', name: { en: 'Faculty of Geosciences', de: 'Fakultät für Geowissenschaften' } },
];
