import type {TranslationKey} from './en';

export const fr: Record<TranslationKey, string> = {
  'app.loading': 'Démarrage de Stickmio...',

  'nav.home': 'Accueil',
  'nav.search': 'Découvrir',
  'nav.library': 'Bibliothèque',
  'nav.addons': 'Addons',
  'nav.account': 'Paramètres',
  'nav.goToHint': 'Aller à {label}',
  'nav.guestMode': 'Mode invité',
  'nav.noSession': 'Hors ligne',
  'nav.guestInitial': 'I',

  'poster.openDetailsHint': 'Ouvrir les détails de {name}',

  'cw.seasonEpisodeTag': 'S{season}:E{episode}',
  'cw.nextShort': 'Suiv.',
  'cw.resume': 'Reprendre',

  'login.title': 'Stickmio pour Vega OS',
  'login.subtitle':
    'La liberté de regarder vos catalogues et addons sur Fire TV',
  'login.modeQr': 'Code QR (Recommandé)',
  'login.modeEmail': 'E-mail et mot de passe',
  'login.modeGuest': 'Continuer en invité',
  'login.qrGenerating': 'Génération du code QR...',
  'login.qrConnecting': 'Connexion à link.stremio.com...',
  'login.qrWaiting':
    'En attente d’autorisation depuis votre mobile ou PC...',
  'login.qrErrorStatus': 'Erreur lors de la génération du code QR',
  'login.qrLinked': 'Compte associé ! Synchronisation...',
  'login.qrCreateError': 'Impossible de générer le code QR',
  'login.qrLoginError': 'Échec de la connexion par code QR',
  'login.qrImageLabel': 'Code QR d’association Stremio',
  'login.qrHeading': 'Associez votre compte Stremio',
  'login.qrStep1':
    '1. Scannez le code QR avec votre téléphone ou ouvrez :',
  'login.qrStep2': '2. Ou saisissez ce code d’association :',
  'login.qrGenerateNew': 'Générer un nouveau code',
  'login.emailHeading': 'Se connecter à Stremio',
  'login.emailLabel': 'Adresse e-mail',
  'login.emailPlaceholder': 'vous@exemple.com',
  'login.emailHint': 'Saisissez l’adresse e-mail de votre compte Stremio',
  'login.passwordLabel': 'Mot de passe',
  'login.passwordHint': 'Saisissez votre mot de passe Stremio',
  'login.missingCredentials':
    'Saisissez votre e-mail et votre mot de passe Stremio.',
  'login.invalidCredentials': 'Identifiants invalides ou erreur réseau',
  'login.signingIn': 'Connexion...',
  'login.signIn': 'Se connecter',
  'login.languageHint': 'Changer la langue de l’interface en {lang}',
  'login.languageAutoShort': 'Auto',

  'home.backdropLabel': 'Arrière-plan en vedette',
  'home.syncingAccount': 'SYNCHRONISATION DU COMPTE',
  'home.boardTitle': 'STICKMIO BOARD',
  'home.welcomeTitle': 'Bienvenue sur Stickmio',
  'home.typeMovie': 'FILM',
  'home.typeSeries': 'SÉRIE',
  'home.defaultDesc':
    'Explorez les catalogues de vos addons et lisez vos flux HTTP ou Debrid instantanément sur Vega OS.',
  'home.continueWatching': 'Continuer à regarder',
  'home.emptyTitle': 'Impossible de charger les catalogues',
  'home.emptySub':
    'Vérifiez votre connexion Internet ou vos addons installés.',
  'home.retry': 'Réessayer',
  'home.moviesLabel': 'Films',
  'home.seriesLabel': 'Séries',
  'home.catalogTopMovies': 'Films populaires',
  'home.catalogTopSeries': 'Séries populaires',
  'home.catalogYearMovies': 'Films récents',
  'home.catalogYearSeries': 'Séries récentes',

  'search.heading': 'Rechercher et Découvrir',
  'search.subheading':
    'Recherchez dans tous vos addons ou explorez par genre',
  'search.placeholder': 'Rechercher un film, une série ou un acteur...',
  'search.ariaLabel': 'Rechercher des films et des séries',
  'search.hint': 'Saisissez le titre à rechercher',
  'search.searching': 'Recherche...',
  'search.button': 'Rechercher',
  'search.clear': 'Effacer',
  'search.loadingGenre': 'Chargement du catalogue par genre...',
  'search.loadingCatalogs': 'Recherche dans les catalogues...',
  'search.emptyGenre': 'Aucun titre trouvé pour ce genre.',
  'search.emptyQuery': 'Aucun résultat pour « {query} ».',
  'search.movies': 'Films',
  'search.series': 'Séries',

  'genre.action': 'Action',
  'genre.scifi': 'Science-Fiction',
  'genre.comedy': 'Comédie',
  'genre.drama': 'Drame',
  'genre.thriller': 'Thriller',
  'genre.animation': 'Animation',

  'library.heading': 'Ma Bibliothèque',
  'library.countSingle': '1 titre enregistré',
  'library.countPlural': '{count} titres enregistrés',
  'library.filterAll': 'Tout',
  'library.filterMovies': 'Films',
  'library.filterSeries': 'Séries',
  'library.syncing': 'Synchronisation...',
  'library.sync': '↻ Synchroniser',
  'library.emptyTitle': 'Votre bibliothèque est vide',
  'library.emptySub':
    'Ajoutez des films ou séries depuis leur fiche pour les retrouver ici et les synchroniser avec votre compte Stremio.',

  'addons.heading': 'Addons',
  'addons.subheading':
    'Gérez vos addons synchronisés ou installez-en de nouveaux via une URL manifest.json.',
  'addons.syncing': 'Synchronisation...',
  'addons.syncAccount': '↻ Synchroniser le compte',
  'addons.installTitle': 'Installer un addon par URL',
  'addons.urlPlaceholder': 'https://votre-addon.exemple/manifest.json',
  'addons.urlLabel': 'URL du manifest.json de l’addon',
  'addons.urlHint': 'Saisissez l’adresse du manifest de l’addon',
  'addons.installing': 'Installation...',
  'addons.install': 'Installer',
  'addons.downloading': 'Téléchargement de manifest.json...',
  'addons.missingUrl': 'Saisissez l’URL d’un manifest.json Stremio.',
  'addons.installSuccess': 'Addon « {name} » installé avec succès.',
  'addons.installError': 'Impossible d’installer l’addon depuis cette URL.',
  'addons.installedCount': 'Addons installés ({count})',
  'addons.official': 'Officiel',
  'addons.disabled': 'Désactivé',
  'addons.enable': 'Activer',
  'addons.disable': 'Désactiver',
  'addons.remove': 'Supprimer',
  'addons.resCatalog': 'Catalogue',
  'addons.resMeta': 'Métadonnées',
  'addons.resStreams': 'Flux',
  'addons.resSubtitles': 'Sous-titres',
  'addons.cinemetaDesc':
    'Catalogue officiel de films et séries pour Stremio.',
  'addons.opensubsDesc':
    'Sous-titres officiels OpenSubtitles v3 pour Stremio.',

  'account.heading': 'Paramètres et Compte',
  'account.cardTitle': 'Compte Stremio',
  'account.guestDesc': 'Mode invité local (sans synchronisation)',
  'account.stats':
    '{addons} {addonWord} · {library} {titleWord} en Bibliothèque',
  'account.addonSingular': 'addon',
  'account.addonPlural': 'addons',
  'account.titleSingular': 'titre',
  'account.titlePlural': 'titres',
  'account.signIn': 'Se connecter à Stremio',
  'account.syncing': 'Synchronisation...',
  'account.syncNow': '↻ Synchroniser',
  'account.signOut': 'Se déconnecter',
  'account.languageTitle': 'Langue de l’application',
  'account.languageAuto': 'Auto ({lang})',
  'account.languageDesc':
    'Choisissez la langue de l’interface. Les menus, messages et sous-titres par défaut s’adaptent à votre choix.',
  'account.serverTitle':
    'Serveur de streaming Stremio (Optionnel · Torrents P2P)',
  'account.serverDesc':
    'Vega OS n’exécute pas de moteur BitTorrent local. Si vous avez Stremio Desktop ou stremio-server sur votre réseau local (par exemple, http://192.168.1.50:11470), saisissez-le ici pour lire directement les liens torrent (infoHash).',
  'account.serverUrlLabel': 'URL du serveur de streaming Stremio',
  'account.serverUrlHint': 'Saisissez l’URL de votre serveur Stremio local',
  'account.testing': 'Test en cours...',
  'account.saveAndTest': 'Enregistrer et tester',
  'account.clear': 'Effacer',
  'account.serverDisabled':
    'Serveur de streaming désactivé (liens HTTP/Debrid directs uniquement).',
  'account.serverConnected':
    'Connecté avec succès{version}. Les torrents P2P seront désormais lus via ce serveur.',
  'account.serverError':
    'URL enregistrée, mais connexion impossible pour le moment : {error}',
  'account.serverCleared': 'Serveur de streaming supprimé.',
  'account.subsTitle': 'Sous-titres externes',
  'account.subsLangLabel': 'Langue prioritaire (OpenSubtitles v3)',
  'account.subsSizeLabel': 'Taille à l’écran',
  'account.sizeSmall': 'Petit',
  'account.sizeMedium': 'Moyen',
  'account.sizeLarge': 'Grand',

  'detail.loading': 'Chargement...',
  'detail.back': '← Retour',
  'detail.cast': 'Distribution : {cast}',
  'detail.resume': '▶ Reprendre ({time})',
  'detail.play': '▶ Lire',
  'detail.inLibrary': '✓ Dans la Bibliothèque',
  'detail.addToLibrary': '+ Bibliothèque',
  'detail.refresh': '↻ Actualiser',
  'detail.specials': 'Spéc.',
  'detail.seasonShort': 'S{season}',
  'detail.episodeSelectHint': 'Sélectionner l’épisode pour charger les flux',
  'detail.episodeLabel': 'ÉPISODE {episode}',
  'detail.episodeFallback': 'Épisode {episode}',
  'detail.streamsHeading': 'Flux disponibles',
  'detail.addonSingular': 'addon',
  'detail.addonPlural': 'addons',
  'detail.streamsCount': '{count} flux',
  'detail.streamsCountSingle': '1 flux',
  'detail.allStreams': 'Tous ({count})',
  'detail.loadingStreamsTitle': 'Recherche de flux dans vos addons...',
  'detail.loadingStreamsSub':
    'Les résultats apparaîtront instantanément à mesure que chaque addon répond.',
  'detail.emptyStreamsTitle': 'Aucun flux lisible trouvé',
  'detail.emptyStreamsSkippedP2p':
    '{count} torrents P2P ont été ignorés car vous n’avez pas d’addon Debrid ni d’URL de serveur de streaming Stremio configurée dans Paramètres.',
  'detail.emptyStreamsNone':
    'Aucun addon de flux n’a renvoyé de résultats. Configurez un addon Debrid (Torrentio/TorBox) ou ajoutez un serveur Stremio dans Paramètres.',
  'detail.playStreamHint': 'Lire ce flux',

  'player.connecting': 'Connexion au flux...',
  'player.connectingTorrent': 'Connexion au serveur torrent...',
  'player.repairingMkv': 'Réparation du flux MKV (pièces jointes ignorées)...',
  'player.trackFallback': 'Piste {index}',
  'player.mkvLargeAttachment':
    'MKV avec pièce jointe volumineuse détecté. Préparation de la lecture...',
  'player.resolvingHeaders': 'Résolution des redirections et des en-têtes...',
  'player.nonVideoError':
    'Le lien a renvoyé {contentType} au lieu d’une vidéo (probablement non mis en cache sur Debrid).',
  'player.httpUnavailable':
    'Le serveur a répondu HTTP {status} (lien expiré ou indisponible).',
  'player.streamTimeout':
    'Le serveur n’a pas fourni la vidéo à temps. Essayez un autre flux.',
  'player.httpErrorPrefix': 'Le serveur a répondu HTTP {status}. ',
  'player.playbackFailed':
    'Impossible de lire ce lien. Essayez un autre flux.',
  'player.buffering': 'Mise en mémoire tampon...',
  'player.mseTimeout': 'Délai d’attente dépassé lors de l’ouverture du flux MSE',
  'player.openTimeout': 'Délai d’attente dépassé lors de l’ouverture du flux.',
  'player.initError': 'Erreur lors de l’initialisation du lecteur Vega OS.',
  'player.errorTitle': 'Erreur de lecture',
  'player.tryNextStream': 'Essayer le flux suivant',
  'player.retry': 'Réessayer',
  'player.backToStreams': 'Retour aux flux',
  'player.resume': '▶ Reprendre',
  'player.pause': '❚❚ Pause',
  'player.audioBtn': 'Audio ({count})',
  'player.subsBtn': 'Sous-titres ({count})',
  'player.streamsBtn': 'Flux ({count})',
  'player.exit': 'Quitter',
  'player.audioModalTitle': 'Piste audio',
  'player.close': 'Fermer',
  'player.audioEmpty':
    'Ce conteneur n’a pas exposé plusieurs pistes audio ou utilise la piste par défaut.',
  'player.selectAudioHint': 'Sélectionner cette piste audio',
  'player.subsModalTitle': 'Sous-titres externes',
  'player.disableSubs': 'Désactiver',
  'player.searchingSubs': 'Recherche de sous-titres sur OpenSubtitles v3...',
  'player.subsEmpty': 'Aucun sous-titre externe trouvé pour cette vidéo.',
  'player.loadSubHint': 'Charger ce sous-titre',
  'player.streamsModalTitle': 'Changer de flux',
  'player.switchStreamHint': 'Passer à ce flux',

  'api.invalidResponse': 'Réponse invalide ({status})',
  'api.httpError': 'Erreur HTTP {status}',
  'api.stremioApiError': 'Erreur de l’API Stremio',
  'api.emptyResponse': 'Réponse vide de Stremio',
  'api.qrCreateFailed': 'Impossible de générer le code QR',
  'api.qrMissingCode': 'Stremio n’a pas renvoyé de code d’association',
  'api.qrPollError': 'Erreur lors de la vérification du code QR',

  'addon.invalidManifestUrl': 'Saisissez une URL manifest.json valide',
  'addon.invalidManifestFile':
    'Ce fichier ne correspond pas à un manifest.json Stremio',
  'addon.invalidServerUrl':
    'Saisissez une URL valide (ex. http://192.168.1.50:11470)',
  'addon.serverConnectFailed':
    'Impossible de se connecter au serveur de streaming',

  'mkv.largeBlockBase':
    'Ce fichier MKV contient un bloc interne trop volumineux{sizeText} (généralement des polices ou pièces jointes intégrées) qui dépasse la limite de 15 Mo du démultiplexeur Matroska de Vega OS.',
  'mkv.largeBlockFallback':
    '{base} La récupération automatique n’a pas pu le lire ({reason}). Essayez un autre flux.',
  'mkv.largeBlockRetry': '{base} Essayez un autre flux.',
  'mkv.statusAnalyzingHeader': 'Analyse de l’en-tête MKV...',
  'mkv.errInvalidEbmlHeader':
    'Le flux ne contient pas d’en-tête EBML/MKV valide.',
  'mkv.errEbmlTooLarge': 'En-tête EBML trop volumineux.',
  'mkv.errIncompleteEbml': 'Impossible de lire l’en-tête EBML complet.',
  'mkv.errMissingSegment': 'Segment Matroska principal introuvable.',
  'mkv.errUnknownElement':
    'Élément Matroska 0x{id} de taille inconnue avant les clusters.',
  'mkv.errInfoTooLarge': 'Élément Matroska Info trop volumineux.',
  'mkv.errTracksTooLarge': 'Élément Matroska Tracks trop volumineux.',
  'mkv.statusSkippingBlock': 'Bloc joint ignoré ({mb} Mo)...',
  'mkv.errMissingTracks': 'Pistes vidéo/audio introuvables dans le MKV.',
  'mkv.errMissingClusters': 'Aucun segment vidéo (Cluster) trouvé dans le MKV.',
  'mkv.errMissingFileSize':
    'Le serveur n’a pas indiqué la taille totale du fichier.',
  'mkv.errAborted': 'Opération annulée.',
  'mkv.errNoXhr':
    'XMLHttpRequest n’est pas disponible dans cet environnement.',
  'mkv.errNoRangeSupport':
    'Le serveur ne prend pas en charge les requêtes HTTP Range (a renvoyé 200).',
  'mkv.errHttpRange':
    'Le serveur a répondu HTTP {status} lors de la lecture de la plage.',
  'mkv.errNonBinaryRange':
    'La réponse de plage n’a pas renvoyé de données binaires.',
  'mkv.errNetworkRange':
    'Erreur réseau lors du téléchargement de la plage vidéo.',
  'mkv.mseCancelled': 'Lecture annulée.',
  'mkv.mseBufferWriteError':
    'Erreur d’écriture des données dans le tampon MSE.',
  'mkv.mseAttachError': 'Impossible d’associer MediaSource au lecteur.',
  'mkv.mseInvalidCluster':
    'Structure Matroska invalide lors de la lecture des clusters.',
  'mkv.mseOpening': 'Ouverture du flux MSE sans pièces jointes...',
  'mkv.mseUnsupportedCodec':
    'Vega OS ne prend pas en charge Matroska MSE pour ce codec.',
  'mkv.mseStreamingError': 'Erreur lors de la diffusion des segments MKV.',
};
