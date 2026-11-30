-- Regalo · para quién es el sorteo: familia, amigos o trabajo. Solo cambia los textos de la web.
-- Los sorteos que ya existían eran todos de familia.

ALTER TABLE eventos ADD COLUMN grupo TEXT NOT NULL DEFAULT 'familia' CHECK (grupo IN ('familia', 'amigos', 'trabajo'));
