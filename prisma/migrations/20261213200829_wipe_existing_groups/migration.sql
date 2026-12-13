-- Hand-written (research.md Decision 11): clears all existing groups so the
-- following migration's NOT NULL Participant columns can be added safely.
-- Cascades to Participant/Expense; production holds only developer test data.
DELETE FROM "Group";
