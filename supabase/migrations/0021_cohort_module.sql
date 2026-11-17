-- Módulo y día en que va cada cohorte, según 4Geeks (current_module, current_day de la cohorte).
-- Lo completa la sincronización de proyectos por corregir (npm run sync:projects).
alter table cohorts add column current_module int;
alter table cohorts add column current_day int;
notify pgrst, 'reload schema';
alter table cohorts add column current_module_name text;   -- nombre del módulo, del programa (syllabus) de 4Geeks
notify pgrst, 'reload schema';
