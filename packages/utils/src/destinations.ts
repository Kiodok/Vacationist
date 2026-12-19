export type DestinationType = 'country' | 'region' | 'city';

export interface DestinationItem {
  slug: string;
  type: DestinationType;
  countryCode: string;
  en: string;
  de: string;
  subtitleEn?: string;
  subtitleDe?: string;
  aliases?: string[];
}

// Curated offline bilingual catalog (~195 countries, ~65 major regions, ~200+ popular cities).
// Zero external API dependency: works 100% offline with instant EN/DE diacritic-folded search.
const COUNTRIES: readonly DestinationItem[] = [
  { slug: 'afghanistan', type: 'country', countryCode: 'AF', en: 'Afghanistan', de: 'Afghanistan' },
  { slug: 'albania', type: 'country', countryCode: 'AL', en: 'Albania', de: 'Albanien' },
  { slug: 'algeria', type: 'country', countryCode: 'DZ', en: 'Algeria', de: 'Algerien' },
  { slug: 'andorra', type: 'country', countryCode: 'AD', en: 'Andorra', de: 'Andorra' },
  { slug: 'angola', type: 'country', countryCode: 'AO', en: 'Angola', de: 'Angola' },
  { slug: 'antigua-and-barbuda', type: 'country', countryCode: 'AG', en: 'Antigua and Barbuda', de: 'Antigua und Barbuda' },
  { slug: 'argentina', type: 'country', countryCode: 'AR', en: 'Argentina', de: 'Argentinien' },
  { slug: 'armenia', type: 'country', countryCode: 'AM', en: 'Armenia', de: 'Armenien' },
  { slug: 'australia', type: 'country', countryCode: 'AU', en: 'Australia', de: 'Australien' },
  { slug: 'austria', type: 'country', countryCode: 'AT', en: 'Austria', de: 'Österreich', aliases: ['Oesterreich'] },
  { slug: 'azerbaijan', type: 'country', countryCode: 'AZ', en: 'Azerbaijan', de: 'Aserbaidschan' },
  { slug: 'bahamas', type: 'country', countryCode: 'BS', en: 'Bahamas', de: 'Bahamas' },
  { slug: 'bahrain', type: 'country', countryCode: 'BH', en: 'Bahrain', de: 'Bahrain' },
  { slug: 'bangladesh', type: 'country', countryCode: 'BD', en: 'Bangladesh', de: 'Bangladesch' },
  { slug: 'barbados', type: 'country', countryCode: 'BB', en: 'Barbados', de: 'Barbados' },
  { slug: 'belarus', type: 'country', countryCode: 'BY', en: 'Belarus', de: 'Belarus', aliases: ['Weißrussland'] },
  { slug: 'belgium', type: 'country', countryCode: 'BE', en: 'Belgium', de: 'Belgien' },
  { slug: 'belize', type: 'country', countryCode: 'BZ', en: 'Belize', de: 'Belize' },
  { slug: 'benin', type: 'country', countryCode: 'BJ', en: 'Benin', de: 'Benin' },
  { slug: 'bhutan', type: 'country', countryCode: 'BT', en: 'Bhutan', de: 'Bhutan' },
  { slug: 'bolivia', type: 'country', countryCode: 'BO', en: 'Bolivia', de: 'Bolivien' },
  { slug: 'bosnia-and-herzegovina', type: 'country', countryCode: 'BA', en: 'Bosnia and Herzegovina', de: 'Bosnien und Herzegowina' },
  { slug: 'botswana', type: 'country', countryCode: 'BW', en: 'Botswana', de: 'Botswana' },
  { slug: 'brazil', type: 'country', countryCode: 'BR', en: 'Brazil', de: 'Brasilien' },
  { slug: 'brunei', type: 'country', countryCode: 'BN', en: 'Brunei', de: 'Brunei' },
  { slug: 'bulgaria', type: 'country', countryCode: 'BG', en: 'Bulgaria', de: 'Bulgarien' },
  { slug: 'burkina-faso', type: 'country', countryCode: 'BF', en: 'Burkina Faso', de: 'Burkina Faso' },
  { slug: 'burundi', type: 'country', countryCode: 'BI', en: 'Burundi', de: 'Burundi' },
  { slug: 'cabo-verde', type: 'country', countryCode: 'CV', en: 'Cabo Verde', de: 'Kap Verde', aliases: ['Cape Verde'] },
  { slug: 'cambodia', type: 'country', countryCode: 'KH', en: 'Cambodia', de: 'Kambodscha' },
  { slug: 'cameroon', type: 'country', countryCode: 'CM', en: 'Cameroon', de: 'Kamerun' },
  { slug: 'canada', type: 'country', countryCode: 'CA', en: 'Canada', de: 'Kanada' },
  { slug: 'central-african-republic', type: 'country', countryCode: 'CF', en: 'Central African Republic', de: 'Zentralafrikanische Republik' },
  { slug: 'chad', type: 'country', countryCode: 'TD', en: 'Chad', de: 'Tschad' },
  { slug: 'chile', type: 'country', countryCode: 'CL', en: 'Chile', de: 'Chile' },
  { slug: 'china', type: 'country', countryCode: 'CN', en: 'China', de: 'China' },
  { slug: 'colombia', type: 'country', countryCode: 'CO', en: 'Colombia', de: 'Kolumbien' },
  { slug: 'comoros', type: 'country', countryCode: 'KM', en: 'Comoros', de: 'Komoren' },
  { slug: 'congo', type: 'country', countryCode: 'CG', en: 'Republic of the Congo', de: 'Republik Kongo' },
  { slug: 'costa-rica', type: 'country', countryCode: 'CR', en: 'Costa Rica', de: 'Costa Rica' },
  { slug: 'croatia', type: 'country', countryCode: 'HR', en: 'Croatia', de: 'Kroatien', aliases: ['Hrvatska'] },
  { slug: 'cuba', type: 'country', countryCode: 'CU', en: 'Cuba', de: 'Kuba' },
  { slug: 'cyprus', type: 'country', countryCode: 'CY', en: 'Cyprus', de: 'Zypern' },
  { slug: 'czechia', type: 'country', countryCode: 'CZ', en: 'Czechia', de: 'Tschechien', aliases: ['Czech Republic'] },
  { slug: 'democratic-republic-of-the-congo', type: 'country', countryCode: 'CD', en: 'Democratic Republic of the Congo', de: 'Demokratische Republik Kongo' },
  { slug: 'denmark', type: 'country', countryCode: 'DK', en: 'Denmark', de: 'Dänemark', aliases: ['Daenemark'] },
  { slug: 'djibouti', type: 'country', countryCode: 'DJ', en: 'Djibouti', de: 'Dschibuti' },
  { slug: 'dominica', type: 'country', countryCode: 'DM', en: 'Dominica', de: 'Dominica' },
  { slug: 'dominican-republic', type: 'country', countryCode: 'DO', en: 'Dominican Republic', de: 'Dominikanische Republik' },
  { slug: 'ecuador', type: 'country', countryCode: 'EC', en: 'Ecuador', de: 'Ecuador' },
  { slug: 'egypt', type: 'country', countryCode: 'EG', en: 'Egypt', de: 'Ägypten', aliases: ['Aegypten'] },
  { slug: 'el-salvador', type: 'country', countryCode: 'SV', en: 'El Salvador', de: 'El Salvador' },
  { slug: 'equatorial-guinea', type: 'country', countryCode: 'GQ', en: 'Equatorial Guinea', de: 'Äquatorialguinea' },
  { slug: 'eritrea', type: 'country', countryCode: 'ER', en: 'Eritrea', de: 'Eritrea' },
  { slug: 'estonia', type: 'country', countryCode: 'EE', en: 'Estonia', de: 'Estland' },
  { slug: 'eswatini', type: 'country', countryCode: 'SZ', en: 'Eswatini', de: 'Eswatini', aliases: ['Swaziland'] },
  { slug: 'ethiopia', type: 'country', countryCode: 'ET', en: 'Ethiopia', de: 'Äthiopien' },
  { slug: 'fiji', type: 'country', countryCode: 'FJ', en: 'Fiji', de: 'Fidschi' },
  { slug: 'finland', type: 'country', countryCode: 'FI', en: 'Finland', de: 'Finnland' },
  { slug: 'france', type: 'country', countryCode: 'FR', en: 'France', de: 'Frankreich' },
  { slug: 'gabon', type: 'country', countryCode: 'GA', en: 'Gabon', de: 'Gabun' },
  { slug: 'gambia', type: 'country', countryCode: 'GM', en: 'Gambia', de: 'Gambia' },
  { slug: 'georgia', type: 'country', countryCode: 'GE', en: 'Georgia', de: 'Georgien' },
  { slug: 'germany', type: 'country', countryCode: 'DE', en: 'Germany', de: 'Deutschland' },
  { slug: 'ghana', type: 'country', countryCode: 'GH', en: 'Ghana', de: 'Ghana' },
  { slug: 'greece', type: 'country', countryCode: 'GR', en: 'Greece', de: 'Griechenland' },
  { slug: 'grenada', type: 'country', countryCode: 'GD', en: 'Grenada', de: 'Grenada' },
  { slug: 'guatemala', type: 'country', countryCode: 'GT', en: 'Guatemala', de: 'Guatemala' },
  { slug: 'guinea', type: 'country', countryCode: 'GN', en: 'Guinea', de: 'Guinea' },
  { slug: 'guinea-bissau', type: 'country', countryCode: 'GW', en: 'Guinea-Bissau', de: 'Guinea-Bissau' },
  { slug: 'guyana', type: 'country', countryCode: 'GY', en: 'Guyana', de: 'Guyana' },
  { slug: 'haiti', type: 'country', countryCode: 'HT', en: 'Haiti', de: 'Haiti' },
  { slug: 'honduras', type: 'country', countryCode: 'HN', en: 'Honduras', de: 'Honduras' },
  { slug: 'hungary', type: 'country', countryCode: 'HU', en: 'Hungary', de: 'Ungarn' },
  { slug: 'iceland', type: 'country', countryCode: 'IS', en: 'Iceland', de: 'Island' },
  { slug: 'india', type: 'country', countryCode: 'IN', en: 'India', de: 'Indien' },
  { slug: 'indonesia', type: 'country', countryCode: 'ID', en: 'Indonesia', de: 'Indonesien' },
  { slug: 'iran', type: 'country', countryCode: 'IR', en: 'Iran', de: 'Iran' },
  { slug: 'iraq', type: 'country', countryCode: 'IQ', en: 'Iraq', de: 'Irak' },
  { slug: 'ireland', type: 'country', countryCode: 'IE', en: 'Ireland', de: 'Irland' },
  { slug: 'israel', type: 'country', countryCode: 'IL', en: 'Israel', de: 'Israel' },
  { slug: 'italy', type: 'country', countryCode: 'IT', en: 'Italy', de: 'Italien', aliases: ['Italia'] },
  { slug: 'ivory-coast', type: 'country', countryCode: 'CI', en: 'Ivory Coast', de: 'Elfenbeinküste', aliases: ['Cote d Ivoire'] },
  { slug: 'jamaica', type: 'country', countryCode: 'JM', en: 'Jamaica', de: 'Jamaika' },
  { slug: 'japan', type: 'country', countryCode: 'JP', en: 'Japan', de: 'Japan' },
  { slug: 'jordan', type: 'country', countryCode: 'JO', en: 'Jordan', de: 'Jordanien' },
  { slug: 'kazakhstan', type: 'country', countryCode: 'KZ', en: 'Kazakhstan', de: 'Kasachstan' },
  { slug: 'kenya', type: 'country', countryCode: 'KE', en: 'Kenya', de: 'Kenia' },
  { slug: 'kiribati', type: 'country', countryCode: 'KI', en: 'Kiribati', de: 'Kiribati' },
  { slug: 'kosovo', type: 'country', countryCode: 'XK', en: 'Kosovo', de: 'Kosovo' },
  { slug: 'kuwait', type: 'country', countryCode: 'KW', en: 'Kuwait', de: 'Kuwait' },
  { slug: 'kyrgyzstan', type: 'country', countryCode: 'KG', en: 'Kyrgyzstan', de: 'Kirgisistan' },
  { slug: 'laos', type: 'country', countryCode: 'LA', en: 'Laos', de: 'Laos' },
  { slug: 'latvia', type: 'country', countryCode: 'LV', en: 'Latvia', de: 'Lettland' },
  { slug: 'lebanon', type: 'country', countryCode: 'LB', en: 'Lebanon', de: 'Libanon' },
  { slug: 'lesotho', type: 'country', countryCode: 'LS', en: 'Lesotho', de: 'Lesotho' },
  { slug: 'liberia', type: 'country', countryCode: 'LR', en: 'Liberia', de: 'Liberia' },
  { slug: 'libya', type: 'country', countryCode: 'LY', en: 'Libya', de: 'Libyen' },
  { slug: 'liechtenstein', type: 'country', countryCode: 'LI', en: 'Liechtenstein', de: 'Liechtenstein' },
  { slug: 'lithuania', type: 'country', countryCode: 'LT', en: 'Lithuania', de: 'Litauen' },
  { slug: 'luxembourg', type: 'country', countryCode: 'LU', en: 'Luxembourg', de: 'Luxemburg' },
  { slug: 'madagascar', type: 'country', countryCode: 'MG', en: 'Madagascar', de: 'Madagaskar' },
  { slug: 'malawi', type: 'country', countryCode: 'MW', en: 'Malawi', de: 'Malawi' },
  { slug: 'malaysia', type: 'country', countryCode: 'MY', en: 'Malaysia', de: 'Malaysia' },
  { slug: 'maldives', type: 'country', countryCode: 'MV', en: 'Maldives', de: 'Malediven' },
  { slug: 'mali', type: 'country', countryCode: 'ML', en: 'Mali', de: 'Mali' },
  { slug: 'malta', type: 'country', countryCode: 'MT', en: 'Malta', de: 'Malta' },
  { slug: 'marshall-islands', type: 'country', countryCode: 'MH', en: 'Marshall Islands', de: 'Marshallinseln' },
  { slug: 'mauritania', type: 'country', countryCode: 'MR', en: 'Mauritania', de: 'Mauretanien' },
  { slug: 'mauritius', type: 'country', countryCode: 'MU', en: 'Mauritius', de: 'Mauritius' },
  { slug: 'mexico', type: 'country', countryCode: 'MX', en: 'Mexico', de: 'Mexiko' },
  { slug: 'micronesia', type: 'country', countryCode: 'FM', en: 'Micronesia', de: 'Mikronesien' },
  { slug: 'moldova', type: 'country', countryCode: 'MD', en: 'Moldova', de: 'Moldau' },
  { slug: 'monaco', type: 'country', countryCode: 'MC', en: 'Monaco', de: 'Monaco' },
  { slug: 'mongolia', type: 'country', countryCode: 'MN', en: 'Mongolia', de: 'Mongolei' },
  { slug: 'montenegro', type: 'country', countryCode: 'ME', en: 'Montenegro', de: 'Montenegro' },
  { slug: 'morocco', type: 'country', countryCode: 'MA', en: 'Morocco', de: 'Marokko' },
  { slug: 'mozambique', type: 'country', countryCode: 'MZ', en: 'Mozambique', de: 'Mosambik' },
  { slug: 'myanmar', type: 'country', countryCode: 'MM', en: 'Myanmar', de: 'Myanmar', aliases: ['Burma'] },
  { slug: 'namibia', type: 'country', countryCode: 'NA', en: 'Namibia', de: 'Namibia' },
  { slug: 'nauru', type: 'country', countryCode: 'NR', en: 'Nauru', de: 'Nauru' },
  { slug: 'nepal', type: 'country', countryCode: 'NP', en: 'Nepal', de: 'Nepal' },
  { slug: 'netherlands', type: 'country', countryCode: 'NL', en: 'Netherlands', de: 'Niederlande', aliases: ['Holland'] },
  { slug: 'new-zealand', type: 'country', countryCode: 'NZ', en: 'New Zealand', de: 'Neuseeland' },
  { slug: 'nicaragua', type: 'country', countryCode: 'NI', en: 'Nicaragua', de: 'Nicaragua' },
  { slug: 'niger', type: 'country', countryCode: 'NE', en: 'Niger', de: 'Niger' },
  { slug: 'nigeria', type: 'country', countryCode: 'NG', en: 'Nigeria', de: 'Nigeria' },
  { slug: 'north-korea', type: 'country', countryCode: 'KP', en: 'North Korea', de: 'Nordkorea' },
  { slug: 'north-macedonia', type: 'country', countryCode: 'MK', en: 'North Macedonia', de: 'Nordmazedonien' },
  { slug: 'norway', type: 'country', countryCode: 'NO', en: 'Norway', de: 'Norwegen' },
  { slug: 'oman', type: 'country', countryCode: 'OM', en: 'Oman', de: 'Oman' },
  { slug: 'pakistan', type: 'country', countryCode: 'PK', en: 'Pakistan', de: 'Pakistan' },
  { slug: 'palau', type: 'country', countryCode: 'PW', en: 'Palau', de: 'Palau' },
  { slug: 'palestine', type: 'country', countryCode: 'PS', en: 'Palestine', de: 'Palästina' },
  { slug: 'panama', type: 'country', countryCode: 'PA', en: 'Panama', de: 'Panama' },
  { slug: 'papua-new-guinea', type: 'country', countryCode: 'PG', en: 'Papua New Guinea', de: 'Papua-Neuguinea' },
  { slug: 'paraguay', type: 'country', countryCode: 'PY', en: 'Paraguay', de: 'Paraguay' },
  { slug: 'peru', type: 'country', countryCode: 'PE', en: 'Peru', de: 'Peru' },
  { slug: 'philippines', type: 'country', countryCode: 'PH', en: 'Philippines', de: 'Philippinen' },
  { slug: 'poland', type: 'country', countryCode: 'PL', en: 'Poland', de: 'Polen' },
  { slug: 'portugal', type: 'country', countryCode: 'PT', en: 'Portugal', de: 'Portugal' },
  { slug: 'qatar', type: 'country', countryCode: 'QA', en: 'Qatar', de: 'Katar' },
  { slug: 'romania', type: 'country', countryCode: 'RO', en: 'Romania', de: 'Rumänien' },
  { slug: 'russia', type: 'country', countryCode: 'RU', en: 'Russia', de: 'Russland' },
  { slug: 'rwanda', type: 'country', countryCode: 'RW', en: 'Rwanda', de: 'Ruanda' },
  { slug: 'saint-kitts-and-nevis', type: 'country', countryCode: 'KN', en: 'Saint Kitts and Nevis', de: 'St. Kitts und Nevis' },
  { slug: 'saint-lucia', type: 'country', countryCode: 'LC', en: 'Saint Lucia', de: 'St. Lucia' },
  { slug: 'saint-vincent-and-the-grenadines', type: 'country', countryCode: 'VC', en: 'Saint Vincent and the Grenadines', de: 'St. Vincent und die Grenadinen' },
  { slug: 'samoa', type: 'country', countryCode: 'WS', en: 'Samoa', de: 'Samoa' },
  { slug: 'san-marino', type: 'country', countryCode: 'SM', en: 'San Marino', de: 'San Marino' },
  { slug: 'sao-tome-and-principe', type: 'country', countryCode: 'ST', en: 'São Tomé and Príncipe', de: 'São Tomé und Príncipe' },
  { slug: 'saudi-arabia', type: 'country', countryCode: 'SA', en: 'Saudi Arabia', de: 'Saudi-Arabien' },
  { slug: 'senegal', type: 'country', countryCode: 'SN', en: 'Senegal', de: 'Senegal' },
  { slug: 'serbia', type: 'country', countryCode: 'RS', en: 'Serbia', de: 'Serbien' },
  { slug: 'seychelles', type: 'country', countryCode: 'SC', en: 'Seychelles', de: 'Seychellen' },
  { slug: 'sierra-leone', type: 'country', countryCode: 'SL', en: 'Sierra Leone', de: 'Sierra Leone' },
  { slug: 'singapore', type: 'country', countryCode: 'SG', en: 'Singapore', de: 'Singapur' },
  { slug: 'slovakia', type: 'country', countryCode: 'SK', en: 'Slovakia', de: 'Slowakei' },
  { slug: 'slovenia', type: 'country', countryCode: 'SI', en: 'Slovenia', de: 'Slowenien' },
  { slug: 'solomon-islands', type: 'country', countryCode: 'SB', en: 'Solomon Islands', de: 'Salomonen' },
  { slug: 'somalia', type: 'country', countryCode: 'SO', en: 'Somalia', de: 'Somalia' },
  { slug: 'south-africa', type: 'country', countryCode: 'ZA', en: 'South Africa', de: 'Südafrika' },
  { slug: 'south-korea', type: 'country', countryCode: 'KR', en: 'South Korea', de: 'Südkorea', aliases: ['Korea'] },
  { slug: 'south-sudan', type: 'country', countryCode: 'SS', en: 'South Sudan', de: 'Südsudan' },
  { slug: 'spain', type: 'country', countryCode: 'ES', en: 'Spain', de: 'Spanien', aliases: ['Espana'] },
  { slug: 'sri-lanka', type: 'country', countryCode: 'LK', en: 'Sri Lanka', de: 'Sri Lanka' },
  { slug: 'sudan', type: 'country', countryCode: 'SD', en: 'Sudan', de: 'Sudan' },
  { slug: 'suriname', type: 'country', countryCode: 'SR', en: 'Suriname', de: 'Suriname' },
  { slug: 'sweden', type: 'country', countryCode: 'SE', en: 'Sweden', de: 'Schweden' },
  { slug: 'switzerland', type: 'country', countryCode: 'CH', en: 'Switzerland', de: 'Schweiz', aliases: ['Suisse', 'Svizzera'] },
  { slug: 'syria', type: 'country', countryCode: 'SY', en: 'Syria', de: 'Syrien' },
  { slug: 'taiwan', type: 'country', countryCode: 'TW', en: 'Taiwan', de: 'Taiwan' },
  { slug: 'tajikistan', type: 'country', countryCode: 'TJ', en: 'Tajikistan', de: 'Tadschikistan' },
  { slug: 'tanzania', type: 'country', countryCode: 'TZ', en: 'Tanzania', de: 'Tansania' },
  { slug: 'thailand', type: 'country', countryCode: 'TH', en: 'Thailand', de: 'Thailand' },
  { slug: 'timor-leste', type: 'country', countryCode: 'TL', en: 'Timor-Leste', de: 'Osttimor' },
  { slug: 'togo', type: 'country', countryCode: 'TG', en: 'Togo', de: 'Togo' },
  { slug: 'tonga', type: 'country', countryCode: 'TO', en: 'Tonga', de: 'Tonga' },
  { slug: 'trinidad-and-tobago', type: 'country', countryCode: 'TT', en: 'Trinidad and Tobago', de: 'Trinidad und Tobago' },
  { slug: 'tunisia', type: 'country', countryCode: 'TN', en: 'Tunisia', de: 'Tunesien' },
  { slug: 'turkey', type: 'country', countryCode: 'TR', en: 'Turkey', de: 'Türkei', aliases: ['Turkiye', 'Tuerkei'] },
  { slug: 'turkmenistan', type: 'country', countryCode: 'TM', en: 'Turkmenistan', de: 'Turkmenistan' },
  { slug: 'tuvalu', type: 'country', countryCode: 'TV', en: 'Tuvalu', de: 'Tuvalu' },
  { slug: 'uganda', type: 'country', countryCode: 'UG', en: 'Uganda', de: 'Uganda' },
  { slug: 'ukraine', type: 'country', countryCode: 'UA', en: 'Ukraine', de: 'Ukraine' },
  { slug: 'united-arab-emirates', type: 'country', countryCode: 'AE', en: 'United Arab Emirates', de: 'Vereinigte Arabische Emirate', aliases: ['UAE', 'VAE'] },
  { slug: 'united-kingdom', type: 'country', countryCode: 'GB', en: 'United Kingdom', de: 'Vereinigtes Königreich', aliases: ['UK', 'Great Britain', 'England', 'Großbritannien', 'Grossbritannien'] },
  { slug: 'united-states', type: 'country', countryCode: 'US', en: 'United States', de: 'USA', aliases: ['United States of America', 'America', 'Amerika', 'Vereinigte Staaten'] },
  { slug: 'uruguay', type: 'country', countryCode: 'UY', en: 'Uruguay', de: 'Uruguay' },
  { slug: 'uzbekistan', type: 'country', countryCode: 'UZ', en: 'Uzbekistan', de: 'Usbekistan' },
  { slug: 'vanuatu', type: 'country', countryCode: 'VU', en: 'Vanuatu', de: 'Vanuatu' },
  { slug: 'vatican-city', type: 'country', countryCode: 'VA', en: 'Vatican City', de: 'Vatikanstadt' },
  { slug: 'venezuela', type: 'country', countryCode: 'VE', en: 'Venezuela', de: 'Venezuela' },
  { slug: 'vietnam', type: 'country', countryCode: 'VN', en: 'Vietnam', de: 'Vietnam' },
  { slug: 'yemen', type: 'country', countryCode: 'YE', en: 'Yemen', de: 'Jemen' },
  { slug: 'zambia', type: 'country', countryCode: 'ZM', en: 'Zambia', de: 'Sambia' },
  { slug: 'zimbabwe', type: 'country', countryCode: 'ZW', en: 'Zimbabwe', de: 'Simbabwe' },
];

const REGIONS: readonly DestinationItem[] = [
  // DACH & Alpine
  { slug: 'alps-ch', type: 'region', countryCode: 'CH', en: 'Swiss Alps', de: 'Schweizer Alpen', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz', aliases: ['Alps', 'Alpen'] },
  { slug: 'graubuenden-ch', type: 'region', countryCode: 'CH', en: 'Graubünden', de: 'Graubünden', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz', aliases: ['Grisons'] },
  { slug: 'valais-ch', type: 'region', countryCode: 'CH', en: 'Valais', de: 'Wallis', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'bernese-oberland-ch', type: 'region', countryCode: 'CH', en: 'Bernese Oberland', de: 'Berner Oberland', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'ticino-ch', type: 'region', countryCode: 'CH', en: 'Ticino', de: 'Tessin', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'lake-geneva-ch', type: 'region', countryCode: 'CH', en: 'Lake Geneva Region', de: 'Genfersee-Region', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'bavaria-de', type: 'region', countryCode: 'DE', en: 'Bavaria', de: 'Bayern', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'allgaeu-de', type: 'region', countryCode: 'DE', en: 'Allgäu', de: 'Allgäu', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Allgau'] },
  { slug: 'black-forest-de', type: 'region', countryCode: 'DE', en: 'Black Forest', de: 'Schwarzwald', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'lake-constance-de', type: 'region', countryCode: 'DE', en: 'Lake Constance', de: 'Bodensee', subtitleEn: 'Germany / Switzerland / Austria', subtitleDe: 'Deutschland / Schweiz / Österreich' },
  { slug: 'sylt-de', type: 'region', countryCode: 'DE', en: 'Sylt', de: 'Sylt', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'ruegen-de', type: 'region', countryCode: 'DE', en: 'Rügen', de: 'Rügen', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Rugen'] },
  { slug: 'baltic-coast-de', type: 'region', countryCode: 'DE', en: 'Baltic Sea Coast', de: 'Ostsee', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'north-sea-de', type: 'region', countryCode: 'DE', en: 'North Sea Coast', de: 'Nordsee', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'moselle-de', type: 'region', countryCode: 'DE', en: 'Moselle Valley', de: 'Mosel', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'harz-de', type: 'region', countryCode: 'DE', en: 'Harz', de: 'Harz', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'saxon-switzerland-de', type: 'region', countryCode: 'DE', en: 'Saxon Switzerland', de: 'Sächsische Schweiz', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'tyrol-at', type: 'region', countryCode: 'AT', en: 'Tyrol', de: 'Tirol', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'salzkammergut-at', type: 'region', countryCode: 'AT', en: 'Salzkammergut', de: 'Salzkammergut', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'vorarlberg-at', type: 'region', countryCode: 'AT', en: 'Vorarlberg', de: 'Vorarlberg', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'carinthia-at', type: 'region', countryCode: 'AT', en: 'Carinthia', de: 'Kärnten', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'wachau-at', type: 'region', countryCode: 'AT', en: 'Wachau', de: 'Wachau', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  // Italy
  { slug: 'south-tyrol-it', type: 'region', countryCode: 'IT', en: 'South Tyrol', de: 'Südtirol', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Alto Adige', 'Sudtirol'] },
  { slug: 'dolomites-it', type: 'region', countryCode: 'IT', en: 'Dolomites', de: 'Dolomiten', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'tuscany-it', type: 'region', countryCode: 'IT', en: 'Tuscany', de: 'Toskana', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'amalfi-coast-it', type: 'region', countryCode: 'IT', en: 'Amalfi Coast', de: 'Amalfiküste', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'lake-garda-it', type: 'region', countryCode: 'IT', en: 'Lake Garda', de: 'Gardasee', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'lake-como-it', type: 'region', countryCode: 'IT', en: 'Lake Como', de: 'Comer See', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'cinque-terre-it', type: 'region', countryCode: 'IT', en: 'Cinque Terre', de: 'Cinque Terre', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'sardinia-it', type: 'region', countryCode: 'IT', en: 'Sardinia', de: 'Sardinien', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'sicily-it', type: 'region', countryCode: 'IT', en: 'Sicily', de: 'Sizilien', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'puglia-it', type: 'region', countryCode: 'IT', en: 'Puglia', de: 'Apulien', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  // Spain & Portugal
  { slug: 'mallorca-es', type: 'region', countryCode: 'ES', en: 'Mallorca', de: 'Mallorca', subtitleEn: 'Spain', subtitleDe: 'Spanien', aliases: ['Majorca'] },
  { slug: 'ibiza-es', type: 'region', countryCode: 'ES', en: 'Ibiza', de: 'Ibiza', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'menorca-es', type: 'region', countryCode: 'ES', en: 'Menorca', de: 'Menorca', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'canary-islands-es', type: 'region', countryCode: 'ES', en: 'Canary Islands', de: 'Kanarische Inseln', subtitleEn: 'Spain', subtitleDe: 'Spanien', aliases: ['Kanaren'] },
  { slug: 'tenerife-es', type: 'region', countryCode: 'ES', en: 'Tenerife', de: 'Teneriffa', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'gran-canaria-es', type: 'region', countryCode: 'ES', en: 'Gran Canaria', de: 'Gran Canaria', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'lanzarote-es', type: 'region', countryCode: 'ES', en: 'Lanzarote', de: 'Lanzarote', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'fuerteventura-es', type: 'region', countryCode: 'ES', en: 'Fuerteventura', de: 'Fuerteventura', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'andalusia-es', type: 'region', countryCode: 'ES', en: 'Andalusia', de: 'Andalusien', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'catalonia-es', type: 'region', countryCode: 'ES', en: 'Catalonia', de: 'Katalonien', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'costa-brava-es', type: 'region', countryCode: 'ES', en: 'Costa Brava', de: 'Costa Brava', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'algarve-pt', type: 'region', countryCode: 'PT', en: 'Algarve', de: 'Algarve', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'madeira-pt', type: 'region', countryCode: 'PT', en: 'Madeira', de: 'Madeira', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'azores-pt', type: 'region', countryCode: 'PT', en: 'Azores', de: 'Azoren', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  // France, Greece, Croatia, Rest of Europe
  { slug: 'provence-fr', type: 'region', countryCode: 'FR', en: 'Provence', de: 'Provence', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'cote-dazur-fr', type: 'region', countryCode: 'FR', en: 'Côte d’Azur', de: 'Côte d’Azur', subtitleEn: 'France', subtitleDe: 'Frankreich', aliases: ['French Riviera', 'Cote d Azur'] },
  { slug: 'corsica-fr', type: 'region', countryCode: 'FR', en: 'Corsica', de: 'Korsika', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'brittany-fr', type: 'region', countryCode: 'FR', en: 'Brittany', de: 'Bretagne', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'normandy-fr', type: 'region', countryCode: 'FR', en: 'Normandy', de: 'Normandie', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'alsace-fr', type: 'region', countryCode: 'FR', en: 'Alsace', de: 'Elsass', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'crete-gr', type: 'region', countryCode: 'GR', en: 'Crete', de: 'Kreta', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'santorini-gr', type: 'region', countryCode: 'GR', en: 'Santorini', de: 'Santorin', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'rhodes-gr', type: 'region', countryCode: 'GR', en: 'Rhodes', de: 'Rhodos', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'corfu-gr', type: 'region', countryCode: 'GR', en: 'Corfu', de: 'Korfu', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'mykonos-gr', type: 'region', countryCode: 'GR', en: 'Mykonos', de: 'Mykonos', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'cyclades-gr', type: 'region', countryCode: 'GR', en: 'Cyclades', de: 'Kykladen', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'istria-hr', type: 'region', countryCode: 'HR', en: 'Istria', de: 'Istrien', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'dalmatia-hr', type: 'region', countryCode: 'HR', en: 'Dalmatia', de: 'Dalmatien', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'scottish-highlands-gb', type: 'region', countryCode: 'GB', en: 'Scottish Highlands', de: 'Schottische Highlands', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich', aliases: ['Scotland', 'Schottland'] },
  { slug: 'cornwall-gb', type: 'region', countryCode: 'GB', en: 'Cornwall', de: 'Cornwall', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich' },
  { slug: 'lofoten-no', type: 'region', countryCode: 'NO', en: 'Lofoten', de: 'Lofoten', subtitleEn: 'Norway', subtitleDe: 'Norwegen' },
  { slug: 'lapland-fi', type: 'region', countryCode: 'FI', en: 'Lapland', de: 'Lappland', subtitleEn: 'Finland', subtitleDe: 'Finnland' },
  // Global popular regions
  { slug: 'bali-id', type: 'region', countryCode: 'ID', en: 'Bali', de: 'Bali', subtitleEn: 'Indonesia', subtitleDe: 'Indonesien' },
  { slug: 'phuket-th', type: 'region', countryCode: 'TH', en: 'Phuket', de: 'Phuket', subtitleEn: 'Thailand', subtitleDe: 'Thailand' },
  { slug: 'krabi-th', type: 'region', countryCode: 'TH', en: 'Krabi', de: 'Krabi', subtitleEn: 'Thailand', subtitleDe: 'Thailand' },
  { slug: 'koh-samui-th', type: 'region', countryCode: 'TH', en: 'Koh Samui', de: 'Ko Samui', subtitleEn: 'Thailand', subtitleDe: 'Thailand' },
  { slug: 'hokkaido-jp', type: 'region', countryCode: 'JP', en: 'Hokkaido', de: 'Hokkaido', subtitleEn: 'Japan', subtitleDe: 'Japan' },
  { slug: 'california-us', type: 'region', countryCode: 'US', en: 'California', de: 'Kalifornien', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'florida-us', type: 'region', countryCode: 'US', en: 'Florida', de: 'Florida', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'hawaii-us', type: 'region', countryCode: 'US', en: 'Hawaii', de: 'Hawaii', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'patagonia-ar', type: 'region', countryCode: 'AR', en: 'Patagonia', de: 'Patagonien', subtitleEn: 'Argentina / Chile', subtitleDe: 'Argentinien / Chile' },
  { slug: 'yucatan-mx', type: 'region', countryCode: 'MX', en: 'Yucatán', de: 'Yucatán', subtitleEn: 'Mexico', subtitleDe: 'Mexiko' },
  { slug: 'zanzibar-tz', type: 'region', countryCode: 'TZ', en: 'Zanzibar', de: 'Sansibar', subtitleEn: 'Tanzania', subtitleDe: 'Tansania' },
];

const CITIES: readonly DestinationItem[] = [
  // Switzerland
  { slug: 'zurich-ch', type: 'city', countryCode: 'CH', en: 'Zurich', de: 'Zürich', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz', aliases: ['Zuerich'] },
  { slug: 'geneva-ch', type: 'city', countryCode: 'CH', en: 'Geneva', de: 'Genf', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz', aliases: ['Geneve'] },
  { slug: 'basel-ch', type: 'city', countryCode: 'CH', en: 'Basel', de: 'Basel', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'bern-ch', type: 'city', countryCode: 'CH', en: 'Bern', de: 'Bern', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'lucerne-ch', type: 'city', countryCode: 'CH', en: 'Lucerne', de: 'Luzern', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'interlaken-ch', type: 'city', countryCode: 'CH', en: 'Interlaken', de: 'Interlaken', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'zermatt-ch', type: 'city', countryCode: 'CH', en: 'Zermatt', de: 'Zermatt', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'st-moritz-ch', type: 'city', countryCode: 'CH', en: 'St. Moritz', de: 'St. Moritz', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'lausanne-ch', type: 'city', countryCode: 'CH', en: 'Lausanne', de: 'Lausanne', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'lugano-ch', type: 'city', countryCode: 'CH', en: 'Lugano', de: 'Lugano', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'grindelwald-ch', type: 'city', countryCode: 'CH', en: 'Grindelwald', de: 'Grindelwald', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  { slug: 'davos-ch', type: 'city', countryCode: 'CH', en: 'Davos', de: 'Davos', subtitleEn: 'Switzerland', subtitleDe: 'Schweiz' },
  // Germany
  { slug: 'berlin-de', type: 'city', countryCode: 'DE', en: 'Berlin', de: 'Berlin', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'munich-de', type: 'city', countryCode: 'DE', en: 'Munich', de: 'München', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Muenchen', 'Munchen'] },
  { slug: 'hamburg-de', type: 'city', countryCode: 'DE', en: 'Hamburg', de: 'Hamburg', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'cologne-de', type: 'city', countryCode: 'DE', en: 'Cologne', de: 'Köln', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Koeln', 'Koln'] },
  { slug: 'frankfurt-de', type: 'city', countryCode: 'DE', en: 'Frankfurt', de: 'Frankfurt am Main', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'stuttgart-de', type: 'city', countryCode: 'DE', en: 'Stuttgart', de: 'Stuttgart', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'dusseldorf-de', type: 'city', countryCode: 'DE', en: 'Düsseldorf', de: 'Düsseldorf', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Duesseldorf'] },
  { slug: 'dresden-de', type: 'city', countryCode: 'DE', en: 'Dresden', de: 'Dresden', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'leipzig-de', type: 'city', countryCode: 'DE', en: 'Leipzig', de: 'Leipzig', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'heidelberg-de', type: 'city', countryCode: 'DE', en: 'Heidelberg', de: 'Heidelberg', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'freiburg-de', type: 'city', countryCode: 'DE', en: 'Freiburg', de: 'Freiburg im Breisgau', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'nuremberg-de', type: 'city', countryCode: 'DE', en: 'Nuremberg', de: 'Nürnberg', subtitleEn: 'Germany', subtitleDe: 'Deutschland', aliases: ['Nuernberg'] },
  { slug: 'bremen-de', type: 'city', countryCode: 'DE', en: 'Bremen', de: 'Bremen', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'garmisch-partenkirchen-de', type: 'city', countryCode: 'DE', en: 'Garmisch-Partenkirchen', de: 'Garmisch-Partenkirchen', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  { slug: 'constance-de', type: 'city', countryCode: 'DE', en: 'Constance', de: 'Konstanz', subtitleEn: 'Germany', subtitleDe: 'Deutschland' },
  // Austria
  { slug: 'vienna-at', type: 'city', countryCode: 'AT', en: 'Vienna', de: 'Wien', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'salzburg-at', type: 'city', countryCode: 'AT', en: 'Salzburg', de: 'Salzburg', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'innsbruck-at', type: 'city', countryCode: 'AT', en: 'Innsbruck', de: 'Innsbruck', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'graz-at', type: 'city', countryCode: 'AT', en: 'Graz', de: 'Graz', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'hallstatt-at', type: 'city', countryCode: 'AT', en: 'Hallstatt', de: 'Hallstatt', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'ischgl-at', type: 'city', countryCode: 'AT', en: 'Ischgl', de: 'Ischgl', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  { slug: 'soelden-at', type: 'city', countryCode: 'AT', en: 'Sölden', de: 'Sölden', subtitleEn: 'Austria', subtitleDe: 'Österreich', aliases: ['Soelden'] },
  { slug: 'kitzbuehel-at', type: 'city', countryCode: 'AT', en: 'Kitzbühel', de: 'Kitzbühel', subtitleEn: 'Austria', subtitleDe: 'Österreich', aliases: ['Kitzbuehel'] },
  { slug: 'st-anton-at', type: 'city', countryCode: 'AT', en: 'St. Anton am Arlberg', de: 'St. Anton am Arlberg', subtitleEn: 'Austria', subtitleDe: 'Österreich' },
  // Spain
  { slug: 'barcelona-es', type: 'city', countryCode: 'ES', en: 'Barcelona', de: 'Barcelona', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'madrid-es', type: 'city', countryCode: 'ES', en: 'Madrid', de: 'Madrid', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'seville-es', type: 'city', countryCode: 'ES', en: 'Seville', de: 'Sevilla', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'valencia-es', type: 'city', countryCode: 'ES', en: 'Valencia', de: 'Valencia', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'malaga-es', type: 'city', countryCode: 'ES', en: 'Málaga', de: 'Málaga', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'palma-de-mallorca-es', type: 'city', countryCode: 'ES', en: 'Palma de Mallorca', de: 'Palma de Mallorca', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'granada-es', type: 'city', countryCode: 'ES', en: 'Granada', de: 'Granada', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'bilbao-es', type: 'city', countryCode: 'ES', en: 'Bilbao', de: 'Bilbao', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'san-sebastian-es', type: 'city', countryCode: 'ES', en: 'San Sebastián', de: 'San Sebastián', subtitleEn: 'Spain', subtitleDe: 'Spanien', aliases: ['Donostia'] },
  { slug: 'marbella-es', type: 'city', countryCode: 'ES', en: 'Marbella', de: 'Marbella', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  { slug: 'alicante-es', type: 'city', countryCode: 'ES', en: 'Alicante', de: 'Alicante', subtitleEn: 'Spain', subtitleDe: 'Spanien' },
  // Portugal
  { slug: 'lisbon-pt', type: 'city', countryCode: 'PT', en: 'Lisbon', de: 'Lissabon', subtitleEn: 'Portugal', subtitleDe: 'Portugal', aliases: ['Lisboa'] },
  { slug: 'porto-pt', type: 'city', countryCode: 'PT', en: 'Porto', de: 'Porto', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'faro-pt', type: 'city', countryCode: 'PT', en: 'Faro', de: 'Faro', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'lagos-pt', type: 'city', countryCode: 'PT', en: 'Lagos', de: 'Lagos', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'sintra-pt', type: 'city', countryCode: 'PT', en: 'Sintra', de: 'Sintra', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  { slug: 'funchal-pt', type: 'city', countryCode: 'PT', en: 'Funchal', de: 'Funchal', subtitleEn: 'Portugal', subtitleDe: 'Portugal' },
  // Italy
  { slug: 'rome-it', type: 'city', countryCode: 'IT', en: 'Rome', de: 'Rom', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Roma'] },
  { slug: 'milan-it', type: 'city', countryCode: 'IT', en: 'Milan', de: 'Mailand', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Milano'] },
  { slug: 'venice-it', type: 'city', countryCode: 'IT', en: 'Venice', de: 'Venedig', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Venezia'] },
  { slug: 'florence-it', type: 'city', countryCode: 'IT', en: 'Florence', de: 'Florenz', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Firenze'] },
  { slug: 'naples-it', type: 'city', countryCode: 'IT', en: 'Naples', de: 'Neapel', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Napoli'] },
  { slug: 'bologna-it', type: 'city', countryCode: 'IT', en: 'Bologna', de: 'Bologna', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'turin-it', type: 'city', countryCode: 'IT', en: 'Turin', de: 'Turin', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Torino'] },
  { slug: 'verona-it', type: 'city', countryCode: 'IT', en: 'Verona', de: 'Verona', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'palermo-it', type: 'city', countryCode: 'IT', en: 'Palermo', de: 'Palermo', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'catania-it', type: 'city', countryCode: 'IT', en: 'Catania', de: 'Catania', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'pisa-it', type: 'city', countryCode: 'IT', en: 'Pisa', de: 'Pisa', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'bolzano-it', type: 'city', countryCode: 'IT', en: 'Bolzano', de: 'Bozen', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'bari-it', type: 'city', countryCode: 'IT', en: 'Bari', de: 'Bari', subtitleEn: 'Italy', subtitleDe: 'Italien' },
  { slug: 'genoa-it', type: 'city', countryCode: 'IT', en: 'Genoa', de: 'Genua', subtitleEn: 'Italy', subtitleDe: 'Italien', aliases: ['Genova'] },
  // France
  { slug: 'paris-fr', type: 'city', countryCode: 'FR', en: 'Paris', de: 'Paris', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'nice-fr', type: 'city', countryCode: 'FR', en: 'Nice', de: 'Nizza', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'lyon-fr', type: 'city', countryCode: 'FR', en: 'Lyon', de: 'Lyon', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'marseille-fr', type: 'city', countryCode: 'FR', en: 'Marseille', de: 'Marseille', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'bordeaux-fr', type: 'city', countryCode: 'FR', en: 'Bordeaux', de: 'Bordeaux', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'strasbourg-fr', type: 'city', countryCode: 'FR', en: 'Strasbourg', de: 'Straßburg', subtitleEn: 'France', subtitleDe: 'Frankreich', aliases: ['Strassburg'] },
  { slug: 'chamonix-fr', type: 'city', countryCode: 'FR', en: 'Chamonix', de: 'Chamonix', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'annecy-fr', type: 'city', countryCode: 'FR', en: 'Annecy', de: 'Annecy', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'cannes-fr', type: 'city', countryCode: 'FR', en: 'Cannes', de: 'Cannes', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  { slug: 'colmar-fr', type: 'city', countryCode: 'FR', en: 'Colmar', de: 'Colmar', subtitleEn: 'France', subtitleDe: 'Frankreich' },
  // UK, Ireland, Benelux
  { slug: 'london-gb', type: 'city', countryCode: 'GB', en: 'London', de: 'London', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich' },
  { slug: 'edinburgh-gb', type: 'city', countryCode: 'GB', en: 'Edinburgh', de: 'Edinburgh', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich' },
  { slug: 'manchester-gb', type: 'city', countryCode: 'GB', en: 'Manchester', de: 'Manchester', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich' },
  { slug: 'liverpool-gb', type: 'city', countryCode: 'GB', en: 'Liverpool', de: 'Liverpool', subtitleEn: 'United Kingdom', subtitleDe: 'Vereinigtes Königreich' },
  { slug: 'dublin-ie', type: 'city', countryCode: 'IE', en: 'Dublin', de: 'Dublin', subtitleEn: 'Ireland', subtitleDe: 'Irland' },
  { slug: 'amsterdam-nl', type: 'city', countryCode: 'NL', en: 'Amsterdam', de: 'Amsterdam', subtitleEn: 'Netherlands', subtitleDe: 'Niederlande' },
  { slug: 'rotterdam-nl', type: 'city', countryCode: 'NL', en: 'Rotterdam', de: 'Rotterdam', subtitleEn: 'Netherlands', subtitleDe: 'Niederlande' },
  { slug: 'utrecht-nl', type: 'city', countryCode: 'NL', en: 'Utrecht', de: 'Utrecht', subtitleEn: 'Netherlands', subtitleDe: 'Niederlande' },
  { slug: 'brussels-be', type: 'city', countryCode: 'BE', en: 'Brussels', de: 'Brüssel', subtitleEn: 'Belgium', subtitleDe: 'Belgien', aliases: ['Bruxelles', 'Brussel'] },
  { slug: 'bruges-be', type: 'city', countryCode: 'BE', en: 'Bruges', de: 'Brügge', subtitleEn: 'Belgium', subtitleDe: 'Belgien', aliases: ['Brugge'] },
  { slug: 'ghent-be', type: 'city', countryCode: 'BE', en: 'Ghent', de: 'Gent', subtitleEn: 'Belgium', subtitleDe: 'Belgien' },
  { slug: 'antwerp-be', type: 'city', countryCode: 'BE', en: 'Antwerp', de: 'Antwerpen', subtitleEn: 'Belgium', subtitleDe: 'Belgien' },
  // Central, Eastern & Nordic Europe
  { slug: 'prague-cz', type: 'city', countryCode: 'CZ', en: 'Prague', de: 'Prag', subtitleEn: 'Czechia', subtitleDe: 'Tschechien', aliases: ['Praha'] },
  { slug: 'budapest-hu', type: 'city', countryCode: 'HU', en: 'Budapest', de: 'Budapest', subtitleEn: 'Hungary', subtitleDe: 'Ungarn' },
  { slug: 'warsaw-pl', type: 'city', countryCode: 'PL', en: 'Warsaw', de: 'Warschau', subtitleEn: 'Poland', subtitleDe: 'Polen', aliases: ['Warszawa'] },
  { slug: 'krakow-pl', type: 'city', countryCode: 'PL', en: 'Krakow', de: 'Krakau', subtitleEn: 'Poland', subtitleDe: 'Polen', aliases: ['Kraków'] },
  { slug: 'gdansk-pl', type: 'city', countryCode: 'PL', en: 'Gdańsk', de: 'Danzig', subtitleEn: 'Poland', subtitleDe: 'Polen', aliases: ['Gdansk'] },
  { slug: 'ljubljana-si', type: 'city', countryCode: 'SI', en: 'Ljubljana', de: 'Ljubljana', subtitleEn: 'Slovenia', subtitleDe: 'Slowenien' },
  { slug: 'bled-si', type: 'city', countryCode: 'SI', en: 'Bled', de: 'Bled', subtitleEn: 'Slovenia', subtitleDe: 'Slowenien' },
  { slug: 'dubrovnik-hr', type: 'city', countryCode: 'HR', en: 'Dubrovnik', de: 'Dubrovnik', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'split-hr', type: 'city', countryCode: 'HR', en: 'Split', de: 'Split', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'zagreb-hr', type: 'city', countryCode: 'HR', en: 'Zagreb', de: 'Zagreb', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'zadar-hr', type: 'city', countryCode: 'HR', en: 'Zadar', de: 'Zadar', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'rovinj-hr', type: 'city', countryCode: 'HR', en: 'Rovinj', de: 'Rovinj', subtitleEn: 'Croatia', subtitleDe: 'Kroatien' },
  { slug: 'kotor-me', type: 'city', countryCode: 'ME', en: 'Kotor', de: 'Kotor', subtitleEn: 'Montenegro', subtitleDe: 'Montenegro' },
  { slug: 'belgrade-rs', type: 'city', countryCode: 'RS', en: 'Belgrade', de: 'Belgrad', subtitleEn: 'Serbia', subtitleDe: 'Serbien' },
  { slug: 'tirana-al', type: 'city', countryCode: 'AL', en: 'Tirana', de: 'Tirana', subtitleEn: 'Albania', subtitleDe: 'Albanien' },
  { slug: 'bucharest-ro', type: 'city', countryCode: 'RO', en: 'Bucharest', de: 'Bukarest', subtitleEn: 'Romania', subtitleDe: 'Rumänien' },
  { slug: 'sofia-bg', type: 'city', countryCode: 'BG', en: 'Sofia', de: 'Sofia', subtitleEn: 'Bulgaria', subtitleDe: 'Bulgarien' },
  { slug: 'athens-gr', type: 'city', countryCode: 'GR', en: 'Athens', de: 'Athen', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'thessaloniki-gr', type: 'city', countryCode: 'GR', en: 'Thessaloniki', de: 'Thessaloniki', subtitleEn: 'Greece', subtitleDe: 'Griechenland' },
  { slug: 'istanbul-tr', type: 'city', countryCode: 'TR', en: 'Istanbul', de: 'Istanbul', subtitleEn: 'Turkey', subtitleDe: 'Türkei' },
  { slug: 'antalya-tr', type: 'city', countryCode: 'TR', en: 'Antalya', de: 'Antalya', subtitleEn: 'Turkey', subtitleDe: 'Türkei' },
  { slug: 'cappadocia-tr', type: 'region', countryCode: 'TR', en: 'Cappadocia', de: 'Kappadokien', subtitleEn: 'Turkey', subtitleDe: 'Türkei' },
  { slug: 'copenhagen-dk', type: 'city', countryCode: 'DK', en: 'Copenhagen', de: 'Kopenhagen', subtitleEn: 'Denmark', subtitleDe: 'Dänemark', aliases: ['Kobenhavn'] },
  { slug: 'stockholm-se', type: 'city', countryCode: 'SE', en: 'Stockholm', de: 'Stockholm', subtitleEn: 'Sweden', subtitleDe: 'Schweden' },
  { slug: 'gothenburg-se', type: 'city', countryCode: 'SE', en: 'Gothenburg', de: 'Göteborg', subtitleEn: 'Sweden', subtitleDe: 'Schweden' },
  { slug: 'oslo-no', type: 'city', countryCode: 'NO', en: 'Oslo', de: 'Oslo', subtitleEn: 'Norway', subtitleDe: 'Norwegen' },
  { slug: 'bergen-no', type: 'city', countryCode: 'NO', en: 'Bergen', de: 'Bergen', subtitleEn: 'Norway', subtitleDe: 'Norwegen' },
  { slug: 'tromso-no', type: 'city', countryCode: 'NO', en: 'Tromsø', de: 'Tromsø', subtitleEn: 'Norway', subtitleDe: 'Norwegen', aliases: ['Tromso'] },
  { slug: 'helsinki-fi', type: 'city', countryCode: 'FI', en: 'Helsinki', de: 'Helsinki', subtitleEn: 'Finland', subtitleDe: 'Finnland' },
  { slug: 'reykjavik-is', type: 'city', countryCode: 'IS', en: 'Reykjavík', de: 'Reykjavík', subtitleEn: 'Iceland', subtitleDe: 'Island', aliases: ['Reykjavik'] },
  { slug: 'tallinn-ee', type: 'city', countryCode: 'EE', en: 'Tallinn', de: 'Tallinn', subtitleEn: 'Estonia', subtitleDe: 'Estland' },
  { slug: 'riga-lv', type: 'city', countryCode: 'LV', en: 'Riga', de: 'Riga', subtitleEn: 'Latvia', subtitleDe: 'Lettland' },
  { slug: 'vilnius-lt', type: 'city', countryCode: 'LT', en: 'Vilnius', de: 'Vilnius', subtitleEn: 'Lithuania', subtitleDe: 'Litauen' },
  { slug: 'valletta-mt', type: 'city', countryCode: 'MT', en: 'Valletta', de: 'Valletta', subtitleEn: 'Malta', subtitleDe: 'Malta' },
  // Americas
  { slug: 'new-york-us', type: 'city', countryCode: 'US', en: 'New York City', de: 'New York City', subtitleEn: 'United States', subtitleDe: 'USA', aliases: ['NYC', 'New York'] },
  { slug: 'los-angeles-us', type: 'city', countryCode: 'US', en: 'Los Angeles', de: 'Los Angeles', subtitleEn: 'United States', subtitleDe: 'USA', aliases: ['LA'] },
  { slug: 'san-francisco-us', type: 'city', countryCode: 'US', en: 'San Francisco', de: 'San Francisco', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'miami-us', type: 'city', countryCode: 'US', en: 'Miami', de: 'Miami', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'las-vegas-us', type: 'city', countryCode: 'US', en: 'Las Vegas', de: 'Las Vegas', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'chicago-us', type: 'city', countryCode: 'US', en: 'Chicago', de: 'Chicago', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'boston-us', type: 'city', countryCode: 'US', en: 'Boston', de: 'Boston', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'seattle-us', type: 'city', countryCode: 'US', en: 'Seattle', de: 'Seattle', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'austin-us', type: 'city', countryCode: 'US', en: 'Austin', de: 'Austin', subtitleEn: 'United States', subtitleDe: 'USA' },
  { slug: 'vancouver-ca', type: 'city', countryCode: 'CA', en: 'Vancouver', de: 'Vancouver', subtitleEn: 'Canada', subtitleDe: 'Kanada' },
  { slug: 'toronto-ca', type: 'city', countryCode: 'CA', en: 'Toronto', de: 'Toronto', subtitleEn: 'Canada', subtitleDe: 'Kanada' },
  { slug: 'montreal-ca', type: 'city', countryCode: 'CA', en: 'Montreal', de: 'Montréal', subtitleEn: 'Canada', subtitleDe: 'Kanada' },
  { slug: 'mexico-city-mx', type: 'city', countryCode: 'MX', en: 'Mexico City', de: 'Mexiko-Stadt', subtitleEn: 'Mexico', subtitleDe: 'Mexiko', aliases: ['CDMX'] },
  { slug: 'cancun-mx', type: 'city', countryCode: 'MX', en: 'Cancún', de: 'Cancún', subtitleEn: 'Mexico', subtitleDe: 'Mexiko', aliases: ['Cancun'] },
  { slug: 'tulum-mx', type: 'city', countryCode: 'MX', en: 'Tulum', de: 'Tulum', subtitleEn: 'Mexico', subtitleDe: 'Mexiko' },
  { slug: 'rio-de-janeiro-br', type: 'city', countryCode: 'BR', en: 'Rio de Janeiro', de: 'Rio de Janeiro', subtitleEn: 'Brazil', subtitleDe: 'Brasilien', aliases: ['Rio'] },
  { slug: 'buenos-aires-ar', type: 'city', countryCode: 'AR', en: 'Buenos Aires', de: 'Buenos Aires', subtitleEn: 'Argentina', subtitleDe: 'Argentinien' },
  { slug: 'lima-pe', type: 'city', countryCode: 'PE', en: 'Lima', de: 'Lima', subtitleEn: 'Peru', subtitleDe: 'Peru' },
  { slug: 'cusco-pe', type: 'city', countryCode: 'PE', en: 'Cusco', de: 'Cusco', subtitleEn: 'Peru', subtitleDe: 'Peru' },
  { slug: 'bogota-co', type: 'city', countryCode: 'CO', en: 'Bogotá', de: 'Bogotá', subtitleEn: 'Colombia', subtitleDe: 'Kolumbien' },
  { slug: 'medellin-co', type: 'city', countryCode: 'CO', en: 'Medellín', de: 'Medellín', subtitleEn: 'Colombia', subtitleDe: 'Kolumbien' },
  { slug: 'cartagena-co', type: 'city', countryCode: 'CO', en: 'Cartagena', de: 'Cartagena', subtitleEn: 'Colombia', subtitleDe: 'Kolumbien' },
  { slug: 'havana-cu', type: 'city', countryCode: 'CU', en: 'Havana', de: 'Havanna', subtitleEn: 'Cuba', subtitleDe: 'Kuba' },
  // Africa & Middle East
  { slug: 'marrakech-ma', type: 'city', countryCode: 'MA', en: 'Marrakech', de: 'Marrakesch', subtitleEn: 'Morocco', subtitleDe: 'Marokko', aliases: ['Marrakesh'] },
  { slug: 'cape-town-za', type: 'city', countryCode: 'ZA', en: 'Cape Town', de: 'Kapstadt', subtitleEn: 'South Africa', subtitleDe: 'Südafrika' },
  { slug: 'cairo-eg', type: 'city', countryCode: 'EG', en: 'Cairo', de: 'Kairo', subtitleEn: 'Egypt', subtitleDe: 'Ägypten' },
  { slug: 'hurghada-eg', type: 'city', countryCode: 'EG', en: 'Hurghada', de: 'Hurghada', subtitleEn: 'Egypt', subtitleDe: 'Ägypten' },
  { slug: 'dubai-ae', type: 'city', countryCode: 'AE', en: 'Dubai', de: 'Dubai', subtitleEn: 'United Arab Emirates', subtitleDe: 'Vereinigte Arabische Emirate' },
  { slug: 'abu-dhabi-ae', type: 'city', countryCode: 'AE', en: 'Abu Dhabi', de: 'Abu Dhabi', subtitleEn: 'United Arab Emirates', subtitleDe: 'Vereinigte Arabische Emirate' },
  { slug: 'muscat-om', type: 'city', countryCode: 'OM', en: 'Muscat', de: 'Maskat', subtitleEn: 'Oman', subtitleDe: 'Oman' },
  { slug: 'amman-jo', type: 'city', countryCode: 'JO', en: 'Amman', de: 'Amman', subtitleEn: 'Jordan', subtitleDe: 'Jordanien' },
  { slug: 'tel-aviv-il', type: 'city', countryCode: 'IL', en: 'Tel Aviv', de: 'Tel Aviv', subtitleEn: 'Israel', subtitleDe: 'Israel' },
  // Asia & Oceania
  { slug: 'tokyo-jp', type: 'city', countryCode: 'JP', en: 'Tokyo', de: 'Tokio', subtitleEn: 'Japan', subtitleDe: 'Japan' },
  { slug: 'kyoto-jp', type: 'city', countryCode: 'JP', en: 'Kyoto', de: 'Kyoto', subtitleEn: 'Japan', subtitleDe: 'Japan' },
  { slug: 'osaka-jp', type: 'city', countryCode: 'JP', en: 'Osaka', de: 'Osaka', subtitleEn: 'Japan', subtitleDe: 'Japan' },
  { slug: 'seoul-kr', type: 'city', countryCode: 'KR', en: 'Seoul', de: 'Seoul', subtitleEn: 'South Korea', subtitleDe: 'Südkorea' },
  { slug: 'bangkok-th', type: 'city', countryCode: 'TH', en: 'Bangkok', de: 'Bangkok', subtitleEn: 'Thailand', subtitleDe: 'Thailand' },
  { slug: 'chiang-mai-th', type: 'city', countryCode: 'TH', en: 'Chiang Mai', de: 'Chiang Mai', subtitleEn: 'Thailand', subtitleDe: 'Thailand' },
  { slug: 'hanoi-vn', type: 'city', countryCode: 'VN', en: 'Hanoi', de: 'Hanoi', subtitleEn: 'Vietnam', subtitleDe: 'Vietnam' },
  { slug: 'ho-chi-minh-city-vn', type: 'city', countryCode: 'VN', en: 'Ho Chi Minh City', de: 'Ho-Chi-Minh-Stadt', subtitleEn: 'Vietnam', subtitleDe: 'Vietnam', aliases: ['Saigon'] },
  { slug: 'singapore-sg', type: 'city', countryCode: 'SG', en: 'Singapore', de: 'Singapur', subtitleEn: 'Singapore', subtitleDe: 'Singapur' },
  { slug: 'kuala-lumpur-my', type: 'city', countryCode: 'MY', en: 'Kuala Lumpur', de: 'Kuala Lumpur', subtitleEn: 'Malaysia', subtitleDe: 'Malaysia' },
  { slug: 'hong-kong-cn', type: 'city', countryCode: 'HK', en: 'Hong Kong', de: 'Hongkong', subtitleEn: 'China', subtitleDe: 'China' },
  { slug: 'beijing-cn', type: 'city', countryCode: 'CN', en: 'Beijing', de: 'Peking', subtitleEn: 'China', subtitleDe: 'China' },
  { slug: 'shanghai-cn', type: 'city', countryCode: 'CN', en: 'Shanghai', de: 'Shanghai', subtitleEn: 'China', subtitleDe: 'China' },
  { slug: 'taipei-tw', type: 'city', countryCode: 'TW', en: 'Taipei', de: 'Taipeh', subtitleEn: 'Taiwan', subtitleDe: 'Taiwan' },
  { slug: 'ubud-id', type: 'city', countryCode: 'ID', en: 'Ubud', de: 'Ubud', subtitleEn: 'Indonesia', subtitleDe: 'Indonesien' },
  { slug: 'delhi-in', type: 'city', countryCode: 'IN', en: 'New Delhi', de: 'Neu-Delhi', subtitleEn: 'India', subtitleDe: 'Indien', aliases: ['Delhi'] },
  { slug: 'mumbai-in', type: 'city', countryCode: 'IN', en: 'Mumbai', de: 'Mumbai', subtitleEn: 'India', subtitleDe: 'Indien' },
  { slug: 'colombo-lk', type: 'city', countryCode: 'LK', en: 'Colombo', de: 'Colombo', subtitleEn: 'Sri Lanka', subtitleDe: 'Sri Lanka' },
  { slug: 'kathmandu-np', type: 'city', countryCode: 'NP', en: 'Kathmandu', de: 'Kathmandu', subtitleEn: 'Nepal', subtitleDe: 'Nepal' },
  { slug: 'sydney-au', type: 'city', countryCode: 'AU', en: 'Sydney', de: 'Sydney', subtitleEn: 'Australia', subtitleDe: 'Australien' },
  { slug: 'melbourne-au', type: 'city', countryCode: 'AU', en: 'Melbourne', de: 'Melbourne', subtitleEn: 'Australia', subtitleDe: 'Australien' },
  { slug: 'auckland-nz', type: 'city', countryCode: 'NZ', en: 'Auckland', de: 'Auckland', subtitleEn: 'New Zealand', subtitleDe: 'Neuseeland' },
  { slug: 'queenstown-nz', type: 'city', countryCode: 'NZ', en: 'Queenstown', de: 'Queenstown', subtitleEn: 'New Zealand', subtitleDe: 'Neuseeland' },
];

export const DESTINATIONS: readonly DestinationItem[] = [...CITIES, ...REGIONS, ...COUNTRIES];

const POPULAR_SLUGS: readonly string[] = [
  'barcelona-es',
  'lisbon-pt',
  'mallorca-es',
  'rome-it',
  'amsterdam-nl',
  'paris-fr',
  'london-gb',
  'berlin-de',
  'munich-de',
  'zurich-ch',
  'vienna-at',
  'prague-cz',
  'dubrovnik-hr',
  'tuscany-it',
  'south-tyrol-it',
  'amalfi-coast-it',
  'algarve-pt',
  'crete-gr',
  'santorini-gr',
  'new-york-us',
  'tokyo-jp',
  'bali-id',
  'iceland',
  'croatia',
  'portugal',
];

const DESTINATIONS_BY_SLUG = new Map<string, DestinationItem>(
  DESTINATIONS.map((item) => [item.slug, item]),
);

const POPULAR_DESTINATIONS: readonly DestinationItem[] = POPULAR_SLUGS
  .map((slug) => DESTINATIONS_BY_SLUG.get(slug))
  .filter((item): item is DestinationItem => item !== undefined);

function foldForSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function countryCodeToFlag(code: string | null | undefined): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return '';
  const A = 0x1f1e6;
  return String.fromCodePoint(
    A + (code.charCodeAt(0) - 65),
    A + (code.charCodeAt(1) - 65),
  );
}

export function formatDestinationLabel(item: DestinationItem, locale: 'en' | 'de'): string {
  const name = locale === 'de' ? item.de : item.en;
  if (item.type === 'country') return name;
  const subtitle = locale === 'de' ? item.subtitleDe : item.subtitleEn;
  return subtitle ? `${name}, ${subtitle}` : name;
}

export function slugifyDestination(input: string): string {
  return foldForSearch(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function scoreMatch(item: DestinationItem, foldedQuery: string, locale: 'en' | 'de'): number {
  const primary = foldForSearch(locale === 'de' ? item.de : item.en);
  const secondary = foldForSearch(locale === 'de' ? item.en : item.de);
  const aliases = (item.aliases ?? []).map(foldForSearch);
  const names = [primary, secondary, ...aliases];

  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    if (n === foldedQuery) return i === 0 ? 100 : 95;
  }
  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    if (n.startsWith(foldedQuery)) return i === 0 ? 85 : 80;
  }
  for (let i = 0; i < names.length; i++) {
    const words = names[i].split(/[\s\-’']+/);
    if (words.some((w) => w.startsWith(foldedQuery))) return i === 0 ? 70 : 65;
  }
  for (const n of names) {
    if (n.includes(foldedQuery)) return 50;
  }
  if (item.countryCode.toLowerCase() === foldedQuery) return 45;

  const subEn = item.subtitleEn ? foldForSearch(item.subtitleEn) : '';
  const subDe = item.subtitleDe ? foldForSearch(item.subtitleDe) : '';
  if (subEn.includes(foldedQuery) || subDe.includes(foldedQuery)) return 30;

  return 0;
}

export function searchDestinations(
  query: string,
  locale: 'en' | 'de',
  limit = 40,
): DestinationItem[] {
  const folded = foldForSearch(query);
  if (!folded) {
    return POPULAR_DESTINATIONS.slice(0, limit);
  }

  const scored: { item: DestinationItem; score: number }[] = [];
  for (const item of DESTINATIONS) {
    const score = scoreMatch(item, folded, locale);
    if (score > 0) scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aName = locale === 'de' ? a.item.de : a.item.en;
    const bName = locale === 'de' ? b.item.de : b.item.en;
    return aName.localeCompare(bName, locale);
  });

  return scored.slice(0, limit).map((s) => s.item);
}
