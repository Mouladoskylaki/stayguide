import en from './book-locales/en-GB.js';
import el from './book-locales/el-GR.js';
import de from './book-locales/de-DE.js';
import fr from './book-locales/fr-FR.js';
import it from './book-locales/it-IT.js';
import es from './book-locales/es-ES.js';
export const BOOK_CATALOGS=Object.freeze({'en-GB':en,'el-GR':el,'de-DE':de,'fr-FR':fr,'it-IT':it,'es-ES':es});
export function bookCatalog(language=null){if(language!==null&&!Object.hasOwn(BOOK_CATALOGS,language))throw new Error('Invalid book language');return BOOK_CATALOGS[language||'en-GB'];}
