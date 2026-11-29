import json
def ul(*items): return '<ul>' + ''.join(f'<li><strong>{k} :</strong> {v}</li>' for k, v in items) + '</ul>'
def why(*items): return '<p><strong>Pourquoi vous allez l’aimer</strong></p><ul>' + ''.join(f'<li>{i}</li>' for i in items) + '</ul>'
LIV = ('<p><strong>Livraison &amp; avantages</strong></p><ul>'
       '<li><strong>Expédition</strong> sous 1 à 3 jours ouvrés, puis <strong>livraison en 7 à 12 jours ouvrés</strong> en France métropolitaine, avec numéro de suivi</li>'
       '<li><strong>Livraison offerte dès 65 €</strong> d’achat (sinon 7,99 €)</li>'
       '<li><strong>Offre par lot :</strong> -5 % dès 2 articles, -10 % dès 3 articles, appliquée automatiquement au panier</li>'
       '<li><strong>14 jours</strong> pour changer d’avis</li></ul>')
D = {}
D['16275331514712'] = ('<p>Le portefeuille qui se prend pour une pochette. Son matelassage losange ponctué de clous dorés attrape la lumière à chaque geste, et sa dragonne vous permet de le porter au poignet les soirs où vous sortez sans sac. Assez grand pour accueillir votre téléphone, il réunit tout l’essentiel avec une élégance qui ne passe pas inaperçue.</p>'
  + why('Téléphone, cartes et monnaie réunis au même endroit', 'Dragonne pour le porter au poignet, mains libres', 'Cinq coloris, du noir intemporel au jaune solaire')
  + ul(('Matière', 'simili-cuir (PU)'), ('Rangements', 'poche pour téléphone, emplacements pour cartes, porte-monnaie'), ('Détails', 'matelassage losange, clous, dragonne'), ('Coloris', 'noir, bleu, rose, jaune, bordeaux')) + LIV)
D['16275331580248'] = ('<p>La pièce maîtresse de votre garde-robe. Ce sac structuré à l’effet croco verni affiche une allure affirmée, rehaussée d’un fermoir tourniquet argenté et d’une ceinture ajustée. Du rendez-vous professionnel au dîner, il vous suit partout, et il est livré avec son portefeuille assorti pour un ensemble parfaitement coordonné.</p>'
  + why('Un ensemble complet : sac + portefeuille assorti, idéal à offrir', 'Trois façons de le porter : main, épaule ou bandoulière', 'Un intérieur organisé en trois compartiments')
  + ul(('Contenu', '1 sac à main + 1 portefeuille assorti'), ('Matière', 'simili-cuir (PU) effet croco'), ('Port', 'main, épaule ou bandoulière'), ('Coloris', 'noir, marron, rouge')) + LIV)
D['16275331973464'] = ('<p>Le petit sac du soir qui fait tout le style. Cette boîte structurée à l’effet croco est soulignée d’une chaîne translucide qui joue avec la lumière. Portée à la main par son anse ou à l’épaule grâce à sa bandoulière amovible, elle accueille l’essentiel, téléphone compris, sans jamais perdre sa ligne.</p>'
  + why('Un format boîte qui garde sa tenue', 'Deux façons de la porter : main ou épaule', 'Assez de place pour un téléphone de 5,5 pouces')
  + ul(('Matière', 'cuir synthétique microfibre effet croco, doublure polyester'), ('Dimensions', '18 × 9 × 10 cm — accueille un téléphone de 5,5 pouces'), ('Fermeture', 'fermoir'), ('Bandoulière', 'chaîne en métal amovible, 110 cm'), ('Poids', '0,5 kg'), ('Coloris', 'noir, beige')) + LIV)
D['16275332104536'] = ('<p>Sortez léger, les mains libres. Cette coque au relief croco réunit téléphone, cartes et billets en un seul accessoire, porté en bandoulière. Sa poche zippée au dos garde vos essentiels à l’abri : parfait pour une course, une balade ou un déjeuner improvisé, sans s’encombrer d’un sac.</p>'
  + why('Plus besoin de sac pour les sorties du quotidien', 'Poche portefeuille zippée pour cartes et billets', 'Disponible pour de nombreux modèles, de l’iPhone 11 à l’iPhone 18 Pro Max')
  + ul(('Type', 'coque arrière rigide avec poche portefeuille'), ('Port', 'cordon bandoulière'), ('Compatibilité', 'de l’iPhone 11 à l’iPhone 18 Pro Max, iPhone SE compris (choisissez votre modèle ci-dessus)'), ('Coloris', 'bordeaux, noir, violet, rose, vert')) + LIV)
D['16275332399448'] = ('<p>Vos cartes essentielles, toujours avec vous. Ce porte-cartes aimanté se fixe au dos de votre iPhone en un geste, reste fin et léger, et vous évite de chercher votre portefeuille au moment de payer, de badger ou de prendre le métro.</p>'
  + why('Fixation aimantée, sans colle ni adhésif', 'Ultra fin : le téléphone garde sa prise en main', 'Trois teintes sobres et faciles à porter')
  + ul(('Fixation', 'aimant intégré, au dos du téléphone'), ('Compatibilité', 'conçu pour iPhone 12, 12 mini, 12 Pro et 12 Pro Max'), ('Coloris', 'noir, jaune, camel')) + LIV)
D['16275332530520'] = ('<p>Petit format, grand effet. Fermé par un fermoir tourniquet doré, ce portefeuille à trois volets se glisse dans les plus petits sacs sans rien sacrifier de l’essentiel. Son grain discret et ses teintes douces lui donnent une allure intemporelle : le cadeau raffiné par excellence, à offrir ou à s’offrir.</p>'
  + why('Un format mini qui se glisse partout', 'Un fermoir doré qui fait toute la différence', 'Cinq coloris, du gris éléphant au blanc')
  + ul(('Matière', 'simili-cuir (PU), doublure polyester'), ('Format', 'trois volets'), ('Fermeture', 'fermoir doré'), ('Coloris', 'gris éléphant, blanc, vert, orange, noir')) + LIV)
json.dump(D, open('v2.json', 'w'), ensure_ascii=False, indent=1)
q = 'mutation(' + ', '.join(f'$i{k}:ProductUpdateInput!' for k in range(len(D))) + '){ ' + ' '.join(f'u{k}: productUpdate(product:$i{k}){{ userErrors{{ field message }} }}' for k in range(len(D))) + ' }'
var = {f'i{k}': {'id': f'gid://shopify/Product/{pid}', 'descriptionHtml': html} for k, (pid, html) in enumerate(D.items())}
print(q); print(json.dumps(var))
