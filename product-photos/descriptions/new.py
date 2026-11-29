import json
D = {}
def ul(*items): return '<ul>' + ''.join(f'<li><strong>{k} :</strong> {v}</li>' for k, v in items) + '</ul>'
def why(*items): return '<p><strong>Pourquoi vous allez l’aimer</strong></p><ul>' + ''.join(f'<li>{i}</li>' for i in items) + '</ul>'

D['16275330531672'] = ('<p>Le plaisir de créer, le résultat d’un vrai sac de tous les jours. Ce kit réunit toutes les pièces et un tutoriel pas à pas pour assembler un grand cabas aux lignes nettes, avec ses surpiqûres contrastées et ses anses marron. Une fois terminé, il vous suit au bureau comme le week-end, et vous pouvez dire « c’est moi qui l’ai fait ».</p>'
  + why('Toutes les pièces fournies, rien à acheter en plus', 'Un format généreux pour les essentiels du quotidien', 'Une idée cadeau originale pour les amatrices de fait-main')
  + ul(('Contenu', 'kit de matériel complet + tutoriel (sac à assembler soi-même)'), ('Matière', 'simili-cuir (PU), doublure simili-cuir'), ('Fermeture', 'zip, poche intérieure'), ('Dimensions une fois assemblé', 'base 31 cm, ouverture 38 cm, hauteur 26 cm, profondeur 10 cm, anses 31 cm'), ('Coloris', 'kaki, blanc, marron, noir — avec ou sans pendentif')))

D['16275330957656'] = ('<p>Un petit sac porté épaule à la silhouette arrondie, à réaliser de vos mains. Le kit contient toutes les pièces et les instructions : un moment créatif et apaisant, pour un accessoire qui vous ressemble vraiment.</p>'
  + why('Kit complet : pièces, anses et accessoires métalliques inclus', 'Un format compact qui se glisse sous le bras', 'Cinq coloris doux pour l’assortir à votre garde-robe')
  + ul(('Contenu', 'kit de matériel complet + instructions (sac à assembler soi-même)'), ('Matière', 'simili-cuir (PU), doublure synthétique'), ('Format', 'petit sac rectangulaire, deux anses'), ('Fermeture', 'zip, poche intérieure pour téléphone'), ('Coloris', 'vert, marron, noir, blanc cassé, kaki')))

D['16275331514712'] = ('<p>Le portefeuille qui se prend pour une pochette. Son matelassage losange ponctué de clous dorés attrape la lumière, et sa dragonne permet de le porter au poignet quand vous sortez sans sac. Assez grand pour votre téléphone, il réunit tout l’essentiel en un seul geste.</p>'
  + why('Poche téléphone, cartes et monnaie réunies', 'Dragonne pour le porter au poignet, mains libres', 'Cinq coloris, du noir intemporel au jaune solaire')
  + ul(('Matière', 'simili-cuir (PU)'), ('Rangements', 'poche pour téléphone, emplacements pour cartes, porte-monnaie'), ('Détails', 'matelassage losange, clous, dragonne'), ('Coloris', 'noir, bleu, rose, jaune, bordeaux')))

D['16275331580248'] = ('<p>Un sac structuré à l’effet croco verni, avec son fermoir tourniquet argenté et sa ceinture ajustée : une allure affirmée, du rendez-vous professionnel au dîner. Il est livré avec son portefeuille assorti, pour un ensemble parfaitement coordonné.</p>'
  + why('Un ensemble complet : sac + portefeuille assorti', 'Trois façons de le porter : main, épaule ou bandoulière', 'Un intérieur organisé en trois compartiments')
  + ul(('Contenu', '1 sac à main + 1 portefeuille assorti'), ('Matière', 'simili-cuir (PU) effet croco'), ('Port', 'main, épaule ou bandoulière'), ('Coloris', 'noir, marron, rouge')))

D['16275331907928'] = ('<p>Des lignes pures et un rabat enveloppe bicolore : ce portefeuille long se tient en main comme une petite pochette. Son fermoir discret garde tout en place, des cartes à la monnaie, avec une élégance qui ne cherche pas à se faire remarquer.</p>'
  + why('Un format long qui range billets et cartes à plat', 'Un rabat bicolore subtil, pour une touche graphique', 'Cinq teintes poudrées et intemporelles')
  + ul(('Format', 'long, rabat enveloppe'), ('Fermeture', 'fermoir'), ('Rangements', 'porte-monnaie et emplacements pour cartes'), ('Coloris', 'noir, bleu, gris, marron clair, rose')))

D['16275331973464'] = ('<p>Une petite boîte structurée à l’effet croco, soulignée d’une chaîne translucide : le sac du soir qui se remarque sans en faire trop. Portée à la main par son anse ou à l’épaule grâce à sa bandoulière amovible, elle accueille l’essentiel, téléphone compris.</p>'
  + why('Un format boîte qui garde sa tenue', 'Deux façons de la porter : main ou épaule', 'Assez de place pour un téléphone de 5,5 pouces')
  + ul(('Matière', 'cuir synthétique microfibre effet croco, doublure polyester'), ('Dimensions', '18 × 9 × 10 cm — accueille un téléphone de 5,5 pouces'), ('Fermeture', 'fermoir'), ('Bandoulière', 'chaîne en métal amovible, 110 cm'), ('Poids', '0,5 kg'), ('Coloris', 'noir, beige')))

D['16275332104536'] = ('<p>Téléphone, cartes et billets réunis en un seul accessoire, porté en bandoulière : vous sortez légère, les mains libres. Le relief croco donne du caractère à cette coque rigide, et la poche zippée au dos garde vos essentiels à l’abri.</p>'
  + why('Plus besoin de sac pour une course ou une balade', 'Poche portefeuille zippée pour cartes et billets', 'Cordon bandoulière pour l’avoir toujours sur soi')
  + ul(('Type', 'coque arrière rigide avec poche portefeuille'), ('Port', 'cordon bandoulière'), ('Compatibilité', 'de l’iPhone 11 à l’iPhone 14 Pro Max (voir les modèles proposés)'), ('Coloris', 'bordeaux, noir, violet, rose, vert')))

D['16275332137304'] = ('<p>Une grande pochette enveloppe au fini métallisé, dont la matière froissée capte la lumière à chaque mouvement. Glissée sous le bras, elle twiste un jean le jour et accompagne une tenue habillée le soir, avec juste ce qu’il faut d’éclat.</p>'
  + why('Un grand format 35 × 25 cm, extra-plat', 'Un fini métallisé qui illumine les tenues les plus simples', 'Cinq teintes, de l’argenté au rose')
  + ul(('Matière', 'simili-cuir (PU)'), ('Dimensions', '35 × 25 × 1 cm'), ('Format', 'enveloppe'), ('Coloris', 'orange, doré, vert, rose, argenté')))

D['16275332399448'] = ('<p>Vos cartes essentielles, directement au dos de votre iPhone. Ce porte-cartes aimanté se fixe en un geste, reste fin et léger, et vous évite de chercher votre portefeuille au moment de payer ou de badger.</p>'
  + why('Fixation aimantée, sans colle ni adhésif', 'Ultra fin : le téléphone garde sa prise en main', 'Trois teintes sobres et faciles à porter')
  + ul(('Fixation', 'aimant intégré, au dos du téléphone'), ('Compatibilité', 'conçu pour iPhone 12, 12 mini, 12 Pro et 12 Pro Max'), ('Coloris', 'noir, jaune, camel')))

D['16275332530520'] = ('<p>Compact, raffiné, et fermé par un fermoir tourniquet doré : ce petit portefeuille à trois volets trouve sa place dans les plus petits sacs, sans rien sacrifier de l’essentiel. Son grain discret et ses teintes douces lui donnent une allure intemporelle.</p>'
  + why('Un format mini qui se glisse partout', 'Un fermoir doré qui fait toute la différence', 'Cinq coloris, du gris éléphant au blanc')
  + ul(('Matière', 'simili-cuir (PU), doublure polyester'), ('Format', 'trois volets'), ('Fermeture', 'fermoir doré'), ('Coloris', 'gris éléphant, blanc, vert, orange, noir')))

D['16275332694360'] = ('<p>Un portefeuille court au style sobre, souligné de surpiqûres contrastées. Pensé pour tout organiser sans épaisseur superflue, il se glisse dans une poche de jean ou de veste et range billets, cartes et monnaie en toute discrétion.</p>'
  + why('Fin : seulement 1,5 cm d’épaisseur', 'Poche zippée pour la monnaie et compartiment caché', 'Une idée cadeau classique, en trois coloris')
  + ul(('Matière', 'simili-cuir (PU)'), ('Dimensions', '12 × 9,7 × 1,5 cm'), ('Rangements', 'compartiment à billets, emplacements pour cartes, porte-photo, poche zippée pour la monnaie, compartiment caché'), ('Coloris', 'noir, marron clair, marron foncé')))

json.dump(D, open('new.json', 'w'), ensure_ascii=False, indent=1)
q = 'mutation(' + ', '.join(f'$i{k}:ProductUpdateInput!' for k in range(len(D))) + '){ ' + ' '.join(f'u{k}: productUpdate(product:$i{k}){{ userErrors{{ field message }} }}' for k in range(len(D))) + ' }'
var = {f'i{k}': {'id': f'gid://shopify/Product/{pid}', 'descriptionHtml': html} for k, (pid, html) in enumerate(D.items())}
json.dump({'q': q, 'v': var}, open('mutation.json', 'w'), ensure_ascii=False)
print(len(D))
