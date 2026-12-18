"""Interactively recover an existing RIGO administrator account.

Run from the backend directory with its configured Python environment. This tool
does not create or promote users and does not run automatically at application
startup.
"""

from getpass import getpass

from sqlalchemy import select

from app.database import SessionLocal
from app.models import User, get_password_hash


def main() -> None:
    session = SessionLocal()
    try:
        admins = session.scalars(
            select(User).where(User.is_admin.is_(True)).order_by(User.id)
        ).all()
        if not admins:
            raise SystemExit(
                "No existe una cuenta administradora. Configura el bootstrap inicial y reinicia RIGO."
            )

        print("Cuentas administradoras existentes:")
        for admin in admins:
            print(f"  {admin.id}: {admin.username}")

        selected_id = input("ID de la cuenta a recuperar: ").strip()
        try:
            admin = next(item for item in admins if item.id == int(selected_id))
        except (ValueError, StopIteration):
            raise SystemExit("ID inválido; no se modificó ninguna cuenta.") from None

        new_username = input(
            f"Nuevo usuario (Enter conserva '{admin.username}'): "
        ).strip()
        if new_username:
            if len(new_username) > 80:
                raise SystemExit("El usuario no puede superar 80 caracteres.")
            existing = session.scalar(select(User).where(User.username == new_username))
            if existing is not None and existing.id != admin.id:
                raise SystemExit("Ese usuario ya está asignado a otra cuenta.")

        password = getpass("Nueva contraseña (mínimo 12 caracteres): ")
        confirmation = getpass("Repite la nueva contraseña: ")
        password_bytes = len(password.encode("utf-8"))
        if password != confirmation:
            raise SystemExit("Las contraseñas no coinciden; no se modificó ninguna cuenta.")
        if len(password) < 12 or password_bytes > 72:
            raise SystemExit(
                "La contraseña debe tener al menos 12 caracteres y no superar 72 bytes UTF-8."
            )

        confirmation_word = input(
            f"Escribe RESTABLECER para actualizar la cuenta '{admin.username}': "
        ).strip()
        if confirmation_word != "RESTABLECER":
            print("Cancelado; no se modificó ninguna cuenta.")
            return

        if new_username:
            admin.username = new_username
        admin.password_hash = get_password_hash(password)
        session.commit()
        print("Acceso actualizado. No se borraron usuarios ni datos de la aplicación.")
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


if __name__ == "__main__":
    main()
