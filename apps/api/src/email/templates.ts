import type { User } from '../accounts/auth.ts';
import { RESET_MINUTES } from '../accounts/auth.ts';
import { escapeHtml, layoutHtml, type MailMessage } from './mailer.ts';

export function passwordResetEmail(user: User, link: string): MailMessage {
  const intro = `Bonjour ${user.name},`;
  const body = `Vous avez demandé à réinitialiser le mot de passe de votre compte SportIQ. Ce lien est valable ${RESET_MINUTES} minutes et ne peut servir qu’une fois.`;
  const ignore = 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.';
  return {
    to: user.email,
    toName: user.name,
    subject: 'Réinitialisation de votre mot de passe SportIQ',
    text: `${intro}\n\n${body}\n\n${link}\n\n${ignore}\n\nSportIQ`,
    html: layoutHtml('Réinitialiser votre mot de passe', [escapeHtml(intro), escapeHtml(body), escapeHtml(ignore)], { label: 'Choisir un nouveau mot de passe', url: link }),
  };
}

export function passwordChangedEmail(user: User, appUrl: string): MailMessage {
  const intro = `Bonjour ${user.name},`;
  const body = 'Le mot de passe de votre compte SportIQ vient d’être modifié, et toutes vos sessions ont été fermées.';
  const warn = 'Si vous n’êtes pas à l’origine de ce changement, réinitialisez immédiatement votre mot de passe et contactez le support.';
  return {
    to: user.email,
    toName: user.name,
    subject: 'Votre mot de passe SportIQ a été modifié',
    text: `${intro}\n\n${body}\n\n${warn}\n\n${appUrl}/#/forgot-password\n\nSportIQ`,
    html: layoutHtml('Mot de passe modifié', [escapeHtml(intro), escapeHtml(body), escapeHtml(warn)], { label: 'Réinitialiser mon mot de passe', url: `${appUrl}/#/forgot-password` }),
  };
}
