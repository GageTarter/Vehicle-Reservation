export default (sequelize, Sequelize) => {
  const Area = sequelize.define(
    "area",
    {
      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
        unique: true,
      },
    },
    {
      tableName: "areas",
      getterMethods: {
        area_id() {
          return this.getDataValue("id");
        },
      },
    },
  );

  return Area;
};
