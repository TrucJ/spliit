-- Hand-written (research.md Decision 11): empties Group before the next
-- migration adds NOT NULL Participant columns. Dev/test data only, cascades.
DELETE FROM "Group";
